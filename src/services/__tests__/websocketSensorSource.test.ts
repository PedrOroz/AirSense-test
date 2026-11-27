import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeReading } from '../../test/fixtures'
import type { ServiceResult, SubscriptionCallback } from '../../types/service'
import type { SensorReading } from '../../types/sensor'
import { createWebSocketSensorSource } from '../websocketSensorSource'
import type { WebSocketFactory } from '../websocketSensorSource'

type Handler = (event: unknown) => void

class FakeWebSocket {
  static instances: FakeWebSocket[] = []

  closed = false
  private readonly handlers = new Map<string, Set<Handler>>()

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this)
  }

  addEventListener(type: string, handler: Handler): void {
    const current = this.handlers.get(type) ?? new Set<Handler>()
    current.add(handler)
    this.handlers.set(type, current)
  }

  emit(type: string, event: unknown = {}): void {
    for (const handler of this.handlers.get(type) ?? []) handler(event)
  }

  open(): void {
    this.emit('open')
  }

  message(payload: unknown): void {
    this.emit('message', { data: JSON.stringify(payload) } as MessageEvent<string>)
  }

  rawMessage(data: string): void {
    this.emit('message', { data } as MessageEvent<string>)
  }

  close(): void {
    this.closed = true
    this.emit('close')
  }
}

function factory(): { webSocketFactory: WebSocketFactory; sockets: FakeWebSocket[] } {
  FakeWebSocket.instances = []
  const webSocketFactory: WebSocketFactory = (url) =>
    new FakeWebSocket(url) as unknown as WebSocket
  return { webSocketFactory, sockets: FakeWebSocket.instances }
}

function collect(): { results: ServiceResult<SensorReading>[]; callback: SubscriptionCallback<SensorReading> } {
  const results: ServiceResult<SensorReading>[] = []
  return { results, callback: (result) => results.push(result) }
}

function unavailableDht(overrides: Partial<SensorReading> = {}): SensorReading {
  return {
    ...makeReading(overrides),
    temperature: null,
    humidity: null,
  } as unknown as SensorReading
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('websocketSensorSource', () => {
  it('delivers a valid reading and exposes latest/history', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].open()
    const reading = makeReading({ connectionStatus: 'CONNECTED' })
    sockets[0].message(reading)

    expect(results).toHaveLength(1)
    if (results[0].ok) expect(results[0].data.mq135).toBe(reading.mq135)
    const latest = source.getLatest()
    expect(latest.ok).toBe(true)
    const history = source.getHistory()
    expect(history.ok).toBe(true)
    if (history.ok) expect(history.data).toHaveLength(1)
    subscription.unsubscribe()
  })

  it('reports malformed JSON through the callback', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].rawMessage('{bad json')

    expect(results).toHaveLength(1)
    expect(results[0].ok).toBe(false)
    if (!results[0].ok) expect(results[0].error.code).toBe('SUBSCRIPTION_TICK_ERROR')
    subscription.unsubscribe()
  })

  it('rejects readings that do not match the contract', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    const reading = makeReading({ connectionStatus: 'CONNECTED' })
    const { trends: _trends, ...invalid } = reading
    sockets[0].message(invalid)

    expect(results).toHaveLength(1)
    expect(results[0].ok).toBe(false)
    subscription.unsubscribe()
  })

  it('keeps a valid MQ-135 reading when DHT11 values are null', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].message(makeReading({ temperature: 22.2, humidity: 50.5 }))

    sockets[0].message(unavailableDht({ mq135: 321 }))

    expect(results).toHaveLength(2)
    const second = results[1]
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.data.mq135).toBe(321)
      expect(second.data.temperature).toBe(22.2)
      expect(second.data.humidity).toBe(50.5)
    }
    subscription.unsubscribe()
  })

  it('does not turn a first null DHT11 reading into zero', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].message(unavailableDht({ mq135: 400 }))

    expect(results).toHaveLength(1)
    if (results[0].ok) {
      expect(results[0].data.mq135).toBe(400)
      expect(results[0].data.temperature).not.toBe(0)
      expect(results[0].data.humidity).not.toBe(0)
    }
    subscription.unsubscribe()
  })

  it('unsubscribes, closes the socket and cancels reconnection', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].emit('close')
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)

    subscription.unsubscribe()
    expect(sockets[1].closed).toBe(true)
    const countAfterUnsubscribe = results.length
    vi.advanceTimersByTime(30_000)
    expect(sockets).toHaveLength(2)
    expect(results).toHaveLength(countAfterUnsubscribe)
  })

  it('reconnects with backoff and reports the disconnection', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    sockets[0].emit('close')

    expect(results).toHaveLength(1)
    if (!results[0].ok) expect(results[0].error.code).toBe('SUBSCRIPTION_TICK_ERROR')
    expect(source.isConnected()).toBe(false)
    vi.advanceTimersByTime(999)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(2)
    sockets[1].open()
    expect(source.isConnected()).toBe(true)
    subscription.unsubscribe()
  })

  it('reports connection state from open/close events only', () => {
    const { webSocketFactory, sockets } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const { callback } = collect()
    const subscription = source.subscribe(callback)
    expect(source.isConnected()).toBe(false)
    sockets[0].open()
    expect(source.isConnected()).toBe(true)
    sockets[0].emit('close')
    expect(source.isConnected()).toBe(false)
    subscription.unsubscribe()
  })

  it('surfaces a factory failure as SUBSCRIPTION_INIT_ERROR', () => {
    const source = createWebSocketSensorSource('ws://test', () => {
      throw new Error('no socket')
    })
    const { results, callback } = collect()
    const subscription = source.subscribe(callback)
    expect(results).toHaveLength(1)
    if (!results[0].ok) expect(results[0].error.code).toBe('SUBSCRIPTION_INIT_ERROR')
    subscription.unsubscribe()
  })

  it('reports an unavailable latest reading before any message', () => {
    const { webSocketFactory } = factory()
    const source = createWebSocketSensorSource('ws://test', webSocketFactory)
    const result = source.getLatest()
    expect(result.ok).toBe(false)
  })
})

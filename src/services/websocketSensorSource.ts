import { MAX_HISTORY_SIZE } from '../types/config'
import type { SensorReading, Trend } from '../types/sensor'
import type { ServiceResult, SubscriptionCallback } from '../types/service'
import type { SensorDataSource } from './sensorDataSource'

export type WebSocketFactory = (url: string) => WebSocket

type WireReading = Omit<SensorReading, 'temperature' | 'humidity'> & {
  temperature: number | null
  humidity: number | null
}

const BASE_RECONNECT_MS = 1000
const MAX_RECONNECT_MS = 10_000

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTrend(value: unknown): value is Trend {
  return value === 'INCREASING' || value === 'STABLE' || value === 'DECREASING'
}

function isDhtValue(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value))
}

function parseReading(value: unknown): WireReading | null {
  if (!isObject(value)) return null
  const { mq135, temperature, humidity, timestamp, connectionStatus, sensorState, trends } = value
  if (typeof mq135 !== 'number' || !Number.isInteger(mq135) || mq135 < 0 || mq135 > 1023) {
    return null
  }
  if (!isDhtValue(temperature) || !isDhtValue(humidity)) return null
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) return null
  if (
    connectionStatus !== 'CONNECTED' &&
    connectionStatus !== 'SIMULATED' &&
    connectionStatus !== 'DISCONNECTED'
  ) {
    return null
  }
  if (
    sensorState !== 'WARMING_UP' &&
    sensorState !== 'AVAILABLE' &&
    sensorState !== 'DISCONNECTED'
  ) {
    return null
  }
  if (
    !isObject(trends) ||
    !isTrend(trends.mq135) ||
    !isTrend(trends.temperature) ||
    !isTrend(trends.humidity)
  ) {
    return null
  }
  return {
    mq135,
    temperature,
    humidity,
    timestamp,
    connectionStatus,
    sensorState,
    trends: {
      mq135: trends.mq135,
      temperature: trends.temperature,
      humidity: trends.humidity,
    },
  }
}

export function createWebSocketSensorSource(
  url: string,
  factory: WebSocketFactory = (target) => new WebSocket(target),
): SensorDataSource {
  const callbacks = new Set<SubscriptionCallback<SensorReading>>()
  let socket: WebSocket | null = null
  let connected = false
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectDelayMs = BASE_RECONNECT_MS
  let deliberatelyClosed = false
  let latest: WireReading | null = null
  const history: WireReading[] = []

  function notify(result: ServiceResult<SensorReading>): void {
    for (const callback of [...callbacks]) callback(result)
  }

  function scheduleReconnect(): void {
    if (reconnectTimer || deliberatelyClosed || callbacks.size === 0) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, reconnectDelayMs)
    reconnectDelayMs = Math.min(reconnectDelayMs * 2, MAX_RECONNECT_MS)
  }

  function handleMessage(event: MessageEvent<string>): void {
    let payload: unknown
    try {
      payload = JSON.parse(event.data)
    } catch (cause) {
      notify({
        ok: false,
        error: { code: 'SUBSCRIPTION_TICK_ERROR', message: 'Malformed sensor payload', cause },
      })
      return
    }
    const reading = parseReading(payload)
    if (!reading) {
      notify({
        ok: false,
        error: { code: 'SUBSCRIPTION_TICK_ERROR', message: 'Invalid sensor reading' },
      })
      return
    }
    if (reading.temperature === null && latest?.temperature != null) {
      reading.temperature = latest.temperature
    }
    if (reading.humidity === null && latest?.humidity != null) {
      reading.humidity = latest.humidity
    }
    latest = reading
    if (history.length >= MAX_HISTORY_SIZE) history.shift()
    history.push(reading)
    notify({ ok: true, data: reading as SensorReading })
  }

  function connect(): void {
    if (socket || deliberatelyClosed) return
    let next: WebSocket
    try {
      next = factory(url)
    } catch (cause) {
      notify({
        ok: false,
        error: { code: 'SUBSCRIPTION_INIT_ERROR', message: 'Could not open sensor WebSocket', cause },
      })
      return
    }
    socket = next
    next.addEventListener('open', () => {
      connected = true
      reconnectDelayMs = BASE_RECONNECT_MS
    })
    next.addEventListener('message', (event) => handleMessage(event as MessageEvent<string>))
    next.addEventListener('error', (event) => {
      notify({
        ok: false,
        error: { code: 'SUBSCRIPTION_TICK_ERROR', message: 'Sensor WebSocket error', cause: event },
      })
    })
    next.addEventListener('close', () => {
      connected = false
      if (socket === next) socket = null
      if (deliberatelyClosed || callbacks.size === 0) return
      notify({
        ok: false,
        error: {
          code: 'SUBSCRIPTION_TICK_ERROR',
          message: 'Sensor WebSocket disconnected; reconnecting',
        },
      })
      scheduleReconnect()
    })
  }

  function close(): void {
    deliberatelyClosed = true
    if (reconnectTimer !== null) clearTimeout(reconnectTimer)
    reconnectTimer = null
    connected = false
    const current = socket
    socket = null
    current?.close()
  }

  return {
    kind: 'websocket',
    subscribe(callback) {
      if (callbacks.size === 0) deliberatelyClosed = false
      callbacks.add(callback)
      connect()
      return {
        unsubscribe: () => {
          callbacks.delete(callback)
          if (callbacks.size === 0) close()
        },
      }
    },
    getLatest() {
      if (!latest) {
        return {
          ok: false,
          error: { code: 'SENSOR_READ_ERROR', message: 'No sensor reading available yet' },
        }
      }
      return { ok: true, data: latest as SensorReading }
    },
    getHistory() {
      return { ok: true, data: history.slice() as SensorReading[] }
    },
    isConnected() {
      return connected
    },
  }
}

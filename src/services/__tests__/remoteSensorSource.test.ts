import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRemoteSensorSource } from '../remoteSensorSource'

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response
}

const validPayload = {
  id: 'reading-1',
  device_id: 'airsense-uno-01',
  mq135_adc: 321,
  temperature_c: null,
  humidity_pct: 47.5,
  measured_at: '2026-11-27T12:00:00.000Z',
  source: 'real',
  connectionStatus: 'CONNECTED',
  sensorState: 'AVAILABLE',
  trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('remoteSensorSource', () => {
  it('maps raw ADC fields and preserves null DHT readings', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(validPayload))
    const source = createRemoteSensorSource(
      { apiUrl: 'https://api.example.com', pollIntervalMs: 1000, deviceId: 'airsense-uno-01' },
      fetcher,
    )
    const results: unknown[] = []
    const subscription = source.subscribe((result) => results.push(result))
    await vi.advanceTimersByTimeAsync(0)

    expect(fetcher).toHaveBeenCalledWith(
      'https://api.example.com/readings/latest?device_id=airsense-uno-01',
    )
    expect(results).toEqual([
      {
        ok: true,
        data: {
          mq135: 321,
          temperature: null,
          humidity: 47.5,
          timestamp: '2026-11-27T12:00:00.000Z',
          connectionStatus: 'CONNECTED',
          sensorState: 'AVAILABLE',
          trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
        },
      },
    ])
    expect(source.isConnected()).toBe(true)
    subscription.unsubscribe()
  })

  it('surfaces invalid payloads as subscription tick errors', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({}))
    const source = createRemoteSensorSource(
      { apiUrl: 'https://api.example.com', pollIntervalMs: 1000 },
      fetcher,
    )
    const results: Array<{ ok: boolean; code?: string }> = []
    source.subscribe((result) =>
      results.push(result.ok ? { ok: true } : { ok: false, code: result.error.code }),
    )
    await vi.advanceTimersByTimeAsync(0)

    expect(results).toEqual([{ ok: false, code: 'SUBSCRIPTION_TICK_ERROR' }])
    expect(source.isConnected()).toBe(false)
  })

  it('polls at the configured interval and stops after the last unsubscribe', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(validPayload))
    const source = createRemoteSensorSource(
      { apiUrl: 'https://api.example.com', pollIntervalMs: 1000 },
      fetcher,
    )
    const first = source.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(fetcher).toHaveBeenCalledTimes(2)

    first.unsubscribe()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('keeps bounded history for the UI-facing cache', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ...validPayload, mq135_adc: 200 }))
    const source = createRemoteSensorSource(
      { apiUrl: 'https://api.example.com', pollIntervalMs: 1000 },
      fetcher,
    )
    const subscription = source.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)

    const result = source.getHistory()
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).toHaveLength(1)
    subscription.unsubscribe()
  })
})

import { MAX_HISTORY_SIZE } from '../types/config'
import type {
  ConnectionStatus,
  SensorReading,
  SensorState,
  Trend,
} from '../types/sensor'
import type { ServiceResult } from '../types/service'
import type { SensorDataSource } from './sensorDataSource'

export type RemoteFetcher = (url: string) => Promise<Response>

export interface RemoteSensorSourceConfig {
  apiUrl: string
  pollIntervalMs: number
  deviceId?: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isDhtValue(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value)
}

function isConnectionStatus(value: unknown): value is ConnectionStatus {
  return value === 'CONNECTED' || value === 'SIMULATED' || value === 'DISCONNECTED'
}

function isSensorState(value: unknown): value is SensorState {
  return value === 'WARMING_UP' || value === 'AVAILABLE' || value === 'DISCONNECTED'
}

function isTrend(value: unknown): value is Trend {
  return value === 'INCREASING' || value === 'STABLE' || value === 'DECREASING'
}

function parseReading(value: unknown): SensorReading | null {
  if (!isObject(value)) return null
  const mq135 = value.mq135 !== undefined ? value.mq135 : value.mq135_adc
  const temperature = value.temperature !== undefined ? value.temperature : value.temperature_c
  const humidity = value.humidity !== undefined ? value.humidity : value.humidity_pct
  const timestamp = value.timestamp !== undefined ? value.timestamp : value.measured_at
  if (!Number.isInteger(mq135) || (mq135 as number) < 0 || (mq135 as number) > 1023) return null
  if (!isDhtValue(temperature) || !isDhtValue(humidity)) return null
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) return null
  if (!isConnectionStatus(value.connectionStatus)) return null
  if (!isSensorState(value.sensorState)) return null
  if (!isObject(value.trends)) return null
  if (
    !isTrend(value.trends.mq135) ||
    !isTrend(value.trends.temperature) ||
    !isTrend(value.trends.humidity)
  ) {
    return null
  }
  return {
    mq135: mq135 as number,
    temperature,
    humidity,
    timestamp,
    connectionStatus: value.connectionStatus,
    sensorState: value.sensorState,
    trends: {
      mq135: value.trends.mq135,
      temperature: value.trends.temperature,
      humidity: value.trends.humidity,
    },
  }
}

export function createRemoteSensorSource(
  config: RemoteSensorSourceConfig,
  fetcher: RemoteFetcher = fetch,
): SensorDataSource {
  const callbacks = new Set<(result: ServiceResult<SensorReading>) => void>()
  const history: SensorReading[] = []
  let latest: SensorReading | null = null
  let connected = false
  let polling = false
  let timer: ReturnType<typeof setInterval> | null = null
  let active = false

  function notify(result: ServiceResult<SensorReading>): void {
    for (const callback of [...callbacks]) callback(result)
  }

  async function poll(): Promise<void> {
    if (polling || !active) return
    polling = true
    try {
      const url = new URL(`${config.apiUrl}/readings/latest`)
      if (config.deviceId) url.searchParams.set('device_id', config.deviceId)
      const response = await fetcher(url.toString())
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const payload: unknown = await response.json()
      const reading = parseReading(payload)
      if (!reading) {
        connected = false
        notify({
          ok: false,
          error: { code: 'SUBSCRIPTION_TICK_ERROR', message: 'Invalid remote sensor reading' },
        })
        return
      }
      connected = true
      latest = reading
      if (!history.some((item) => item.timestamp === reading.timestamp)) {
        if (history.length >= MAX_HISTORY_SIZE) history.shift()
        history.push(reading)
      }
      notify({ ok: true, data: reading })
    } catch (cause) {
      connected = false
      notify({
        ok: false,
        error: { code: 'SUBSCRIPTION_TICK_ERROR', message: 'Could not read remote sensor data', cause },
      })
    } finally {
      polling = false
    }
  }

  function start(): void {
    if (timer !== null) return
    active = true
    void poll()
    timer = setInterval(() => void poll(), config.pollIntervalMs)
  }

  function stop(): void {
    active = false
    if (timer !== null) clearInterval(timer)
    timer = null
    connected = false
  }

  return {
    kind: 'remote',
    subscribe(callback) {
      callbacks.add(callback)
      start()
      return {
        unsubscribe: () => {
          callbacks.delete(callback)
          if (callbacks.size === 0) stop()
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
      return { ok: true, data: latest }
    },
    getHistory() {
      return { ok: true, data: history.slice() }
    },
    isConnected() {
      return connected
    },
  }
}

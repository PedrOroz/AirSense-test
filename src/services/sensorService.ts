import { filterReadingsByWindow } from '../utils/timeFilter'
import { getSensorSourceConfig } from '../types/config'
import type { DataSourceType, HistoryQuery } from '../types/config'
import type { SensorReading } from '../types/sensor'
import type { ServiceResult, Subscription, SubscriptionCallback } from '../types/service'
import { simulatedDataModule } from '../simulation/simulatedDataModule'
import type { SensorDataSource } from './sensorDataSource'
import { createRemoteSensorSource } from './remoteSensorSource'
import { createWebSocketSensorSource } from './websocketSensorSource'

export function createSimulatedSource(): SensorDataSource {
  return {
    kind: 'simulated',
    subscribe(callback: SubscriptionCallback<SensorReading>): Subscription {
      return simulatedDataModule.start({ intervalMs: 5000 }, callback)
    },
    getLatest(): ServiceResult<SensorReading> {
      const reading = simulatedDataModule.getLatest()
      if (!reading) {
        return {
          ok: false,
          error: { code: 'SENSOR_READ_ERROR', message: 'No sensor reading available yet' },
        }
      }
      return { ok: true, data: reading }
    },
    getHistory(): ServiceResult<SensorReading[]> {
      return { ok: true, data: simulatedDataModule.getHistory() }
    },
    isConnected(): boolean {
      return true
    },
  }
}

export function resolveSensorSource(): SensorDataSource {
  const config = getSensorSourceConfig()
  if (config.type === 'websocket') return createWebSocketSensorSource(config.websocketUrl)
  if (config.type === 'remote') {
    return createRemoteSensorSource({
      apiUrl: config.apiUrl,
      pollIntervalMs: config.pollIntervalMs,
      deviceId: config.deviceId,
    })
  }
  return createSimulatedSource()
}

let currentSource: SensorDataSource = createSimulatedSource()

export function configureSensorSource(source: SensorDataSource): void {
  currentSource = source
}

/** Sole UI-facing entry point for sensor data. Never throws. */
export const sensorService = {
  subscribe(callback: SubscriptionCallback<SensorReading>): Subscription {
    try {
      return currentSource.subscribe(callback)
    } catch (cause) {
      callback({
        ok: false,
        error: {
          code: 'SUBSCRIPTION_INIT_ERROR',
          message: 'Could not start the sensor subscription',
          cause,
        },
      })
      return { unsubscribe: () => undefined }
    }
  },

  getLatest(): ServiceResult<SensorReading> {
    try {
      return currentSource.getLatest()
    } catch (cause) {
      return {
        ok: false,
        error: { code: 'SENSOR_READ_ERROR', message: 'Failed to read sensor data', cause },
      }
    }
  },

  getHistory(query?: HistoryQuery): ServiceResult<SensorReading[]> {
    try {
      const result = currentSource.getHistory()
      if (!result.ok) return result
      let readings = result.data
      if (query?.window) readings = filterReadingsByWindow(readings, query.window)
      if (query?.before) {
        const before = Date.parse(query.before)
        readings = readings.filter((reading) => Date.parse(reading.timestamp) < before)
      }
      if (query?.limit !== undefined) readings = readings.slice(-query.limit)
      return { ok: true, data: readings }
    } catch (cause) {
      return {
        ok: false,
        error: { code: 'SENSOR_READ_ERROR', message: 'Failed to read sensor history', cause },
      }
    }
  },

  isConnected(): boolean {
    try {
      return currentSource.isConnected()
    } catch {
      return false
    }
  },

  getSourceType(): DataSourceType {
    return currentSource.kind
  },
}

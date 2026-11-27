import type { LucideIcon } from 'lucide-react'
import type { AlertThresholds } from './alert'

export interface ExperimentalThresholds {
  low: { max: number }
  medium: { max: number }
}

export interface SimulationConfig {
  intervalMs: number
  rng?: () => number
}

export const SIMULATION_DEFAULTS = {
  intervalMs: 5000,
  minIntervalMs: 1000,
  maxIntervalMs: 10000,
  temperature: { min: 15, max: 40 },
  humidity: { min: 20, max: 95 },
  mq135: { min: 100, max: 900 },
  warmupPeriodMs: 30_000,
} as const

export const DEFAULT_THRESHOLDS = {
  mq135: { warning: 500, critical: 750 },
  temperature: { warning: 30, critical: 36 },
  humidity: { warning: 70, critical: 85 },
} satisfies Record<'mq135' | 'temperature' | 'humidity', AlertThresholds>

export const EXPERIMENTAL_ADC_THRESHOLDS: ExperimentalThresholds = {
  low: { max: 300 },
  medium: { max: 600 },
}

export const MAX_HISTORY_SIZE = 1000
export const DASHBOARD_CHART_SIZE = 20

export type DataSourceType = 'simulated' | 'websocket'

export const DEFAULT_WEBSOCKET_URL = 'ws://localhost:8000/ws/sensors'

export function resolveDataSourceType(value: string | undefined): DataSourceType {
  return value === 'websocket' ? 'websocket' : 'simulated'
}

export interface SensorSourceConfig {
  type: DataSourceType
  websocketUrl: string
}

export function getSensorSourceConfig(): SensorSourceConfig {
  const websocketUrl = import.meta.env.VITE_WS_URL
  return {
    type: resolveDataSourceType(import.meta.env.VITE_SENSOR_SOURCE),
    websocketUrl:
      typeof websocketUrl === 'string' && websocketUrl.trim() !== ''
        ? websocketUrl
        : DEFAULT_WEBSOCKET_URL,
  }
}

export type TimeWindow = '10min' | '30min' | '1hour' | 'session'

export interface HistoryQuery {
  limit?: number
  before?: string
  window?: TimeWindow
}

export interface RouteConfig {
  path: string
  label: string
  icon: LucideIcon
}

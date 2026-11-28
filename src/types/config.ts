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

export type DataSourceType = 'simulated' | 'websocket' | 'remote'

export const DEFAULT_WEBSOCKET_URL = 'ws://localhost:8000/ws/sensors'
export const DEFAULT_API_URL = 'http://localhost:8001'
export const DEFAULT_REMOTE_POLL_INTERVAL_MS = 5000

export function resolveDataSourceType(value: string | undefined): DataSourceType {
  if (value === 'websocket') return 'websocket'
  if (value === 'remote') return 'remote'
  return 'simulated'
}

export interface SensorSourceConfig {
  type: DataSourceType
  websocketUrl: string
  apiUrl: string
  pollIntervalMs: number
  deviceId?: string
}

function resolvePollIntervalMs(value: unknown): number {
  if (typeof value !== 'string' || value.trim() === '') return DEFAULT_REMOTE_POLL_INTERVAL_MS
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REMOTE_POLL_INTERVAL_MS
}

export function getSensorSourceConfig(): SensorSourceConfig {
  const websocketUrl = import.meta.env.VITE_WS_URL
  const apiUrl = import.meta.env.VITE_API_URL
  const deviceId = import.meta.env.VITE_DEVICE_ID
  return {
    type: resolveDataSourceType(import.meta.env.VITE_SENSOR_SOURCE),
    websocketUrl:
      typeof websocketUrl === 'string' && websocketUrl.trim() !== ''
        ? websocketUrl
        : DEFAULT_WEBSOCKET_URL,
    apiUrl:
      typeof apiUrl === 'string' && apiUrl.trim() !== ''
        ? apiUrl.trim().replace(/\/$/, '')
        : DEFAULT_API_URL,
    pollIntervalMs: resolvePollIntervalMs(import.meta.env.VITE_SENSOR_POLL_INTERVAL_MS),
    deviceId: typeof deviceId === 'string' && deviceId.trim() !== '' ? deviceId.trim() : undefined,
  }
}

export type ChatSourceType = 'local' | 'remote'

export const DEFAULT_CHAT_MODEL_NAME = 'Claude Haiku 4.5'

export function resolveChatSource(value: string | undefined): ChatSourceType {
  return value === 'remote' ? 'remote' : 'local'
}

export interface ChatSourceConfig {
  type: ChatSourceType
  apiUrl: string
  modelName: string
}

export function getChatSourceConfig(): ChatSourceConfig {
  const rawApiUrl = import.meta.env.VITE_CHAT_API_URL
  const rawModelName = import.meta.env.VITE_CHAT_MODEL_NAME
  return {
    type: resolveChatSource(import.meta.env.VITE_CHAT_SOURCE),
    apiUrl:
      typeof rawApiUrl === 'string' && rawApiUrl.trim() !== ''
        ? rawApiUrl.trim().replace(/\/$/, '')
        : getSensorSourceConfig().apiUrl,
    modelName:
      typeof rawModelName === 'string' && rawModelName.trim() !== ''
        ? rawModelName.trim()
        : DEFAULT_CHAT_MODEL_NAME,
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

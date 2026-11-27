export type HistoryMetric = 'mq135' | 'temperature' | 'humidity'

export interface HistoricalReading {
  id: string
  device_id: string
  mq135_adc: number
  temperature_c: number | null
  humidity_pct: number | null
  measured_at: string
  received_at: string
  source: 'real'
}

export interface HistoryPage {
  items: HistoricalReading[]
  total: number
  limit: number
  offset: number
  has_more: boolean
}

export interface MetricStats {
  count: number
  avg: number | null
  min: number | null
  max: number | null
}

export interface HistoryStats {
  device_id: string | null
  start: string | null
  end: string | null
  total_readings: number
  first_measured_at: string | null
  last_measured_at: string | null
  metrics: Record<HistoryMetric, MetricStats>
}

export interface HistorySummary {
  total_readings: number
  devices: string[]
  first_measured_at: string | null
  last_measured_at: string | null
  latest_reading: HistoricalReading | null
  stats: Record<HistoryMetric, MetricStats>
}

export interface HistoryQueryParams {
  device_id?: string
  start?: string
  end?: string
  metric?: HistoryMetric
  limit?: number
  offset?: number
}

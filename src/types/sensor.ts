export type ConnectionStatus = 'CONNECTED' | 'SIMULATED' | 'DISCONNECTED'

export type SensorState = 'WARMING_UP' | 'AVAILABLE' | 'DISCONNECTED'

export type Trend = 'INCREASING' | 'STABLE' | 'DECREASING'

export interface SensorReading {
  mq135: number // raw ADC integer (0–1023) — analog index only
  temperature: number | null // float, one decimal, °C; null when the DHT reading is unavailable
  humidity: number | null // float, one decimal, % RH; null when the DHT reading is unavailable
  timestamp: string // ISO 8601
  connectionStatus: ConnectionStatus
  sensorState: SensorState
  trends: {
    mq135: Trend
    temperature: Trend
    humidity: Trend
  }
}

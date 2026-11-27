import type { Alert } from '../types/alert'
import type { SensorReading } from '../types/sensor'

export function makeReading(overrides: Partial<SensorReading> = {}): SensorReading {
  return {
    mq135: 320,
    temperature: 22.5,
    humidity: 45.2,
    timestamp: new Date().toISOString(),
    connectionStatus: 'SIMULATED',
    sensorState: 'AVAILABLE',
    trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
    ...overrides,
  }
}

export function makeAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'alert-1',
    severity: 'Warning',
    status: 'Active',
    sensorType: 'MQ135',
    measuredValue: 620,
    warningThreshold: 500,
    criticalThreshold: 750,
    timestamp: new Date().toISOString(),
    recommendation: 'Ventila el aula.',
    ...overrides,
  }
}

export function makeReadingHistory(count: number, start = Date.now()): SensorReading[] {
  return Array.from({ length: count }, (_, index) =>
    makeReading({
      timestamp: new Date(start - (count - index) * 1000).toISOString(),
      mq135: 200 + index,
    }),
  )
}

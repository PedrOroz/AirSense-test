export type Severity = 'Info' | 'Warning' | 'Critical'

export type SensorType = 'MQ135' | 'Temperature' | 'Humidity'

export type AlertStatus = 'Active' | 'Acknowledged' | 'Recovered'

export interface AlertThresholds {
  warning: number
  critical: number
}

export interface ThresholdConfig {
  mq135: AlertThresholds
  temperature: AlertThresholds
  humidity: AlertThresholds
}

export interface Alert {
  id: string
  severity: Severity
  status: AlertStatus
  sensorType: SensorType
  measuredValue: number
  warningThreshold: number
  criticalThreshold: number
  timestamp: string
  acknowledgedAt?: string
  recoveredAt?: string
  recommendation: string
}

export type SensorAlertState = 'Normal' | 'Warning' | 'Critical'

export interface AlertSystemState {
  mq135: SensorAlertState
  temperature: SensorAlertState
  humidity: SensorAlertState
}

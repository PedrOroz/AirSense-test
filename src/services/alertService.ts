import { DEFAULT_THRESHOLDS } from '../types/config'
import type { Alert, AlertSystemState, SensorType, ThresholdConfig } from '../types/alert'
import type { SensorReading } from '../types/sensor'
import type { ServiceResult } from '../types/service'
import { classifyReading } from '../utils/alertClassifier'

const SENSOR_KEYS: SensorType[] = ['MQ135', 'Temperature', 'Humidity']

const RECOMMENDATIONS: Record<SensorType, Record<string, string>> = {
  MQ135: {
    Warning: 'Ventila el aula y revisa la causa del aumento del índice analógico.',
    Critical: 'Abre puertas y ventanas y suspende la actividad si persiste.',
  },
  Temperature: {
    Warning: 'Revisa la climatización y reduce la exposición directa al sol.',
    Critical: 'Enfría el aula y avisa al personal responsable.',
  },
  Humidity: {
    Warning: 'Comprueba condensaciones y mejora la ventilación.',
    Critical: 'Actúa sobre la humedad y revisa posibles filtraciones.',
  },
}

function createAlertService(thresholds: ThresholdConfig = DEFAULT_THRESHOLDS) {
  let state: AlertSystemState = { mq135: 'Normal', temperature: 'Normal', humidity: 'Normal' }
  let alerts: Alert[] = []
  let sequence = 0

  function keyFor(sensor: SensorType): keyof AlertSystemState {
    if (sensor === 'MQ135') return 'mq135'
    if (sensor === 'Temperature') return 'temperature'
    return 'humidity'
  }

  function valueFor(reading: SensorReading, sensor: SensorType): number | null {
    if (sensor === 'MQ135') return reading.mq135
    if (sensor === 'Temperature') return reading.temperature
    return reading.humidity
  }

  function recover(sensor: SensorType, timestamp: string): Alert | null {
    const target = alerts.find(
      (alert) => alert.sensorType === sensor && alert.status !== 'Recovered',
    )
    if (!target) return null
    target.status = 'Recovered'
    target.recoveredAt = timestamp
    return target
  }

  return {
    evaluateReading(reading: SensorReading): ServiceResult<Alert[]> {
      try {
        const emitted: Alert[] = []
        for (const sensor of SENSOR_KEYS) {
          const value = valueFor(reading, sensor)
          if (value === null || !Number.isFinite(value)) continue
          const key = keyFor(sensor)
          const limit = thresholds[key]
          const result = classifyReading(value, limit, state[key])
          state[key] = result.newState

          if (!result.shouldEmitAlert || !result.severity) continue
          if (result.severity === 'Info') {
            const recovered = recover(sensor, reading.timestamp)
            if (recovered) emitted.push({ ...recovered })
            continue
          }

          const alert: Alert = {
            id: `alert-${Date.now()}-${++sequence}`,
            severity: result.severity,
            status: 'Active',
            sensorType: sensor,
            measuredValue: value,
            warningThreshold: limit.warning,
            criticalThreshold: limit.critical,
            timestamp: reading.timestamp,
            recommendation: RECOMMENDATIONS[sensor][result.severity],
          }
          alerts.unshift(alert)
          emitted.push({ ...alert })
        }
        return { ok: true, data: emitted }
      } catch (cause) {
        return {
          ok: false,
          error: { code: 'ALERT_EVAL_ERROR', message: 'Failed to evaluate reading', cause },
        }
      }
    },

    acknowledge(id: string): ServiceResult<void> {
      try {
        const alert = alerts.find((item) => item.id === id)
        if (!alert || alert.status !== 'Active') {
          return { ok: false, error: { code: 'ALERT_EVAL_ERROR', message: 'Alert not actionable' } }
        }
        alert.status = 'Acknowledged'
        alert.acknowledgedAt = new Date().toISOString()
        return { ok: true, data: undefined }
      } catch (cause) {
        return {
          ok: false,
          error: { code: 'ALERT_EVAL_ERROR', message: 'Failed to acknowledge alert', cause },
        }
      }
    },

    markRecovered(sensor: SensorType): ServiceResult<void> {
      try {
        recover(sensor, new Date().toISOString())
        return { ok: true, data: undefined }
      } catch (cause) {
        return {
          ok: false,
          error: { code: 'ALERT_EVAL_ERROR', message: 'Failed to recover alert', cause },
        }
      }
    },

    getAlerts(): ServiceResult<Alert[]> {
      try {
        return { ok: true, data: alerts.map((alert) => ({ ...alert })) }
      } catch (cause) {
        return {
          ok: false,
          error: { code: 'ALERT_EVAL_ERROR', message: 'Failed to read alerts', cause },
        }
      }
    },
  }
}

export const alertService = createAlertService()
export { createAlertService }

import type { AlertThresholds, SensorAlertState, Severity } from '../types/alert'

export interface ClassificationResult {
  newState: SensorAlertState
  shouldEmitAlert: boolean
  severity: Severity | null
}

/**
 * Classify one reading against experimental two-threshold alert rules.
 *
 * Comparisons are strict, so a value exactly equal to `critical` is Warning.
 * An alert is emitted only when the severity state changes, or on recovery.
 *
 * @param value - measured sensor value
 * @param thresholds - experimental warning and critical thresholds
 * @param previousState - last known alert state for this sensor
 */
export function classifyReading(
  value: number,
  thresholds: AlertThresholds,
  previousState: SensorAlertState,
): ClassificationResult {
  if (value > thresholds.critical) {
    return {
      newState: 'Critical',
      shouldEmitAlert: previousState !== 'Critical',
      severity: 'Critical',
    }
  }

  if (value > thresholds.warning) {
    return {
      newState: 'Warning',
      shouldEmitAlert: previousState !== 'Warning',
      severity: 'Warning',
    }
  }

  if (previousState === 'Warning' || previousState === 'Critical') {
    return { newState: 'Normal', shouldEmitAlert: true, severity: 'Info' }
  }

  return { newState: 'Normal', shouldEmitAlert: false, severity: null }
}

import type { ExperimentalThresholds } from '../types/config'

export type AnalogIndexTier = 'Low' | 'Medium' | 'High'

/**
 * Derive the tier for a raw analog index using experimental thresholds.
 *
 * @param value - raw ADC analog index (0–1023)
 * @param thresholds - experimental tier boundaries
 * @returns exactly one of 'Low', 'Medium', 'High'
 */
export function deriveAnalogIndexLabel(
  value: number,
  thresholds: ExperimentalThresholds,
): AnalogIndexTier {
  if (value <= thresholds.low.max) return 'Low'
  if (value <= thresholds.medium.max) return 'Medium'
  return 'High'
}

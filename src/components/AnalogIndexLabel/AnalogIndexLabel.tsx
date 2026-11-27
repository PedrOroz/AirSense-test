import type { ExperimentalThresholds } from '../../types/config'
import { deriveAnalogIndexLabel } from '../../utils/analogIndexLabel'

export interface AnalogIndexLabelProps {
  reading: number
  thresholds: ExperimentalThresholds
}

export function AnalogIndexLabel({ reading, thresholds }: AnalogIndexLabelProps) {
  return <span>{`${deriveAnalogIndexLabel(reading, thresholds)} (experimental)`}</span>
}

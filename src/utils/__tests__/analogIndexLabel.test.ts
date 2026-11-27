import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EXPERIMENTAL_ADC_THRESHOLDS } from '../../types/config'
import { deriveAnalogIndexLabel, type AnalogIndexTier } from '../analogIndexLabel'

const VALID_TIERS: AnalogIndexTier[] = ['Low', 'Medium', 'High']
const FORBIDDEN_LABELS = ['Good', 'Moderate', 'Poor']

describe('deriveAnalogIndexLabel', () => {
  it('derives the tier from experimental thresholds', () => {
    expect(deriveAnalogIndexLabel(200, EXPERIMENTAL_ADC_THRESHOLDS)).toBe('Low')
    expect(deriveAnalogIndexLabel(300, EXPERIMENTAL_ADC_THRESHOLDS)).toBe('Low')
    expect(deriveAnalogIndexLabel(301, EXPERIMENTAL_ADC_THRESHOLDS)).toBe('Medium')
    expect(deriveAnalogIndexLabel(600, EXPERIMENTAL_ADC_THRESHOLDS)).toBe('Medium')
    expect(deriveAnalogIndexLabel(601, EXPERIMENTAL_ADC_THRESHOLDS)).toBe('High')
  })

  it('Property 19: derivation is deterministic and total', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1023 }),
        fc.integer({ min: 0, max: 900 }),
        fc.integer({ min: 1, max: 123 }),
        (value, lowMax, mediumGap) => {
          const thresholds = { low: { max: lowMax }, medium: { max: lowMax + mediumGap } }
          const result = deriveAnalogIndexLabel(value, thresholds)

          expect(VALID_TIERS).toContain(result)
          expect(deriveAnalogIndexLabel(value, thresholds)).toBe(result)
          expect(FORBIDDEN_LABELS).not.toContain(result)
        },
      ),
      { numRuns: 100 },
    )
  })
})

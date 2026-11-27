import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AlertThresholds, SensorAlertState, Severity } from '../../types/alert'
import { classifyReading } from '../alertClassifier'

const STATES: SensorAlertState[] = ['Normal', 'Warning', 'Critical']

function expectCorrectClassification(
  value: number,
  thresholds: AlertThresholds,
  previousState: SensorAlertState,
): void {
  const result = classifyReading(value, thresholds, previousState)

  if (value > thresholds.critical) {
    expect(result).toEqual({
      newState: 'Critical',
      shouldEmitAlert: previousState !== 'Critical',
      severity: 'Critical',
    })
  } else if (value > thresholds.warning) {
    expect(result).toEqual({
      newState: 'Warning',
      shouldEmitAlert: previousState !== 'Warning',
      severity: 'Warning',
    })
  } else if (previousState !== 'Normal') {
    expect(result).toEqual({ newState: 'Normal', shouldEmitAlert: true, severity: 'Info' })
  } else {
    expect(result).toEqual({ newState: 'Normal', shouldEmitAlert: false, severity: null })
  }
}

describe('classifyReading', () => {
  it('classifies the Warning/Critical boundary as Warning', () => {
    expect(classifyReading(750, { warning: 500, critical: 750 }, 'Normal')).toEqual({
      newState: 'Warning',
      shouldEmitAlert: true,
      severity: 'Warning',
    })
  })

  it('emits only one alert on a threshold crossing', () => {
    const thresholds = { warning: 500, critical: 750 }
    const first = classifyReading(600, thresholds, 'Normal')
    const second = classifyReading(650, thresholds, first.newState)
    expect(first.shouldEmitAlert).toBe(true)
    expect(second.shouldEmitAlert).toBe(false)
    expect(classifyReading(400, thresholds, second.newState)).toEqual({
      newState: 'Normal',
      shouldEmitAlert: true,
      severity: 'Info',
    })
  })

  it('Property 6: classification is correct and complete for every sensor domain', () => {
    const domains = [
      { min: 0, max: 1023 },
      { min: 15, max: 40 },
      { min: 0, max: 100 },
    ]

    for (const domain of domains) {
      fc.assert(
        fc.property(
          fc.integer({ min: domain.min, max: domain.max }),
          fc.integer({ min: domain.min, max: domain.max - 1 }),
          fc.integer({ min: 1, max: 20 }),
          fc.constantFrom(...STATES),
          (value, warning, gap, previousState) => {
            const critical = Math.min(domain.max, warning + gap)
            expectCorrectClassification(value, { warning, critical }, previousState)
          },
        ),
        { numRuns: 100 },
      )
    }
  })

  it('Property 7: one alert per threshold-crossing event', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 0, max: 800 }),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 101, max: 220 }),
        (count, warning, warningOffset, criticalOffset) => {
          const thresholds: AlertThresholds = { warning, critical: warning + criticalOffset }
          const aboveWarning = warning + warningOffset
          const values = Array.from({ length: count }, () => aboveWarning)

          const emissions = values.reduce<{ state: SensorAlertState; emitted: number }>(
            (acc, value) => {
              const result = classifyReading(value, thresholds, acc.state)
              return {
                state: result.newState,
                emitted: acc.emitted + Number(result.shouldEmitAlert),
              }
            },
            { state: 'Normal', emitted: 0 },
          )

          expect(emissions.emitted).toBe(1)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('never emits a repeated severity while the sensor stays above the threshold', () => {
    const severities: Array<Severity | null> = []
    let state: SensorAlertState = 'Normal'
    for (const value of [600, 610, 620, 630]) {
      const result = classifyReading(value, { warning: 500, critical: 750 }, state)
      severities.push(result.shouldEmitAlert ? result.severity : null)
      state = result.newState
    }
    expect(severities).toEqual(['Warning', null, null, null])
  })
})

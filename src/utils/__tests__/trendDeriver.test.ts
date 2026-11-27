import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { deriveTrend } from '../trendDeriver'

const VALID_TRENDS = ['INCREASING', 'STABLE', 'DECREASING'] as const

describe('deriveTrend', () => {
  it('returns STABLE with fewer than six samples', () => {
    for (let length = 1; length < 6; length += 1) {
      expect(deriveTrend(Array.from({ length }, () => 42), 1)).toBe('STABLE')
    }
  })

  it('compares the last three readings with the previous three', () => {
    expect(deriveTrend([0, 0, 0, 100, 100, 100], 15)).toBe('INCREASING')
    expect(deriveTrend([100, 100, 100, 0, 0, 0], 15)).toBe('DECREASING')
    expect(deriveTrend([10, 10, 10, 12, 12, 12], 15)).toBe('STABLE')
  })

  it('Property 21: derivation is total and deterministic', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -1000, max: 1000, noNaN: true }), {
          minLength: 1,
          maxLength: 40,
        }),
        fc.double({ min: 0.0001, max: 100, noNaN: true }),
        (history, threshold) => {
          const result = deriveTrend(history, threshold)

          expect(VALID_TRENDS).toContain(result)
          expect(deriveTrend(history, threshold)).toBe(result)
          if (history.length < 6) expect(result).toBe('STABLE')
        },
      ),
      { numRuns: 100 },
    )
  })
})

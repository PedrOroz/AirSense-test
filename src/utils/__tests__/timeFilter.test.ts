import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeWindow } from '../../types/config'
import type { SensorReading } from '../../types/sensor'
import { filterReadingsByWindow } from '../timeFilter'

const NOW = Date.parse('2026-01-01T12:00:00.000Z')

function reading(offsetMs: number, id: number): SensorReading {
  return {
    mq135: 300 + (id % 100),
    temperature: 22.5,
    humidity: 50.5,
    timestamp: new Date(NOW + offsetMs).toISOString(),
    connectionStatus: 'SIMULATED',
    sensorState: 'AVAILABLE',
    trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
  }
}

const WINDOW_MS: Record<Exclude<TimeWindow, 'session'>, number> = {
  '10min': 10 * 60 * 1000,
  '30min': 30 * 60 * 1000,
  '1hour': 60 * 60 * 1000,
}

describe('filterReadingsByWindow', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps session readings and applies finite windows inclusively', () => {
    const readings = [
      reading(-59 * 60 * 1000, 1),
      reading(-30 * 60 * 1000, 2),
      reading(-5 * 60 * 1000, 3),
      reading(1000, 4),
    ]

    expect(filterReadingsByWindow(readings, 'session')).toHaveLength(4)
    expect(filterReadingsByWindow(readings, '10min')).toEqual([readings[2]])
    expect(filterReadingsByWindow(readings, '30min')).toEqual([readings[1], readings[2]])
  })

  it('Property 20: temporal filter is a subset predicate', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -7200_000, max: 7200_000 }), { maxLength: 30 }),
        fc.constantFrom<TimeWindow>('10min', '30min', '1hour', 'session'),
        (offsets, window) => {
          const readings = offsets.map((offset, index) => reading(offset, index))
          const result = filterReadingsByWindow(readings, window)

          expect(result.length).toBeLessThanOrEqual(readings.length)

          for (const item of result) {
            expect(readings).toContainEqual(item)
            if (window === 'session') continue
            const timestamp = Date.parse(item.timestamp)
            expect(timestamp).toBeGreaterThanOrEqual(NOW - WINDOW_MS[window])
            expect(timestamp).toBeLessThanOrEqual(NOW)
          }

          if (window !== 'session') {
            for (const item of readings) {
              const timestamp = Date.parse(item.timestamp)
              const inside = timestamp >= NOW - WINDOW_MS[window] && timestamp <= NOW
              expect(result.includes(item)).toBe(inside)
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})

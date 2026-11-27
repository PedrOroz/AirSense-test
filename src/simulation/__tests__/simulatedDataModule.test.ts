import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SIMULATION_DEFAULTS } from '../../types/config'
import type { SensorReading } from '../../types/sensor'
import { createSimulationEngine, resolveInterval } from '../simulatedDataModule'

function seededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function collectReadings(rng: () => number, count: number): SensorReading[] {
  const engine = createSimulationEngine()
  const readings: SensorReading[] = []
  const subscription = engine.start(
    { intervalMs: 1000, rng },
    (result) => {
      if (result.ok) readings.push(result.data)
    },
  )
  vi.advanceTimersByTime(count * 1000)
  subscription.unsubscribe()
  return readings
}

describe('simulatedDataModule', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('Property 1: readings conform to the schema', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (seed) => {
        for (const reading of collectReadings(seededRng(seed), 8)) {
          expect(Number.isInteger(reading.mq135)).toBe(true)
          expect(reading.mq135).toBeGreaterThanOrEqual(100)
          expect(reading.mq135).toBeLessThanOrEqual(900)
          for (const metric of ['temperature', 'humidity'] as const) {
            const value = reading[metric]
            expect(value === null || Math.round(value * 10) / 10 === value).toBe(true)
          }
          expect(Number.isNaN(Date.parse(reading.timestamp))).toBe(false)
          expect(['CONNECTED', 'SIMULATED', 'DISCONNECTED']).toContain(reading.connectionStatus)
          expect(['WARMING_UP', 'AVAILABLE', 'DISCONNECTED']).toContain(reading.sensorState)
          for (const trend of Object.values(reading.trends)) {
            expect(['INCREASING', 'STABLE', 'DECREASING']).toContain(trend)
          }
        }
      }),
      { numRuns: 100 },
    )
  })

  it('Property 2: interval clamping', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50000, max: 50000 }), (intervalMs) => {
        const expected =
          intervalMs >= SIMULATION_DEFAULTS.minIntervalMs &&
          intervalMs <= SIMULATION_DEFAULTS.maxIntervalMs
            ? intervalMs
            : SIMULATION_DEFAULTS.intervalMs
        expect(resolveInterval(intervalMs)).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })

  it('uses the resolved interval when subscribing', () => {
    const intervals: number[] = []
    const engine = createSimulationEngine({
      setInterval: ((_fn: () => void, ms: number) => {
        intervals.push(ms)
        return 1 as unknown as ReturnType<typeof setInterval>
      }) as typeof setInterval,
      clearInterval: (() => undefined) as typeof clearInterval,
      now: () => 0,
    })
    engine.start({ intervalMs: 777, rng: seededRng(1) }, () => undefined)
    expect(intervals).toEqual([5000])
  })

  it('Property 3: temperature and humidity stay in bounds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (seed) => {
        for (const reading of collectReadings(seededRng(seed), 10)) {
          expect(reading.temperature).toBeGreaterThanOrEqual(SIMULATION_DEFAULTS.temperature.min)
          expect(reading.temperature).toBeLessThanOrEqual(SIMULATION_DEFAULTS.temperature.max)
          expect(reading.humidity).toBeGreaterThanOrEqual(SIMULATION_DEFAULTS.humidity.min)
          expect(reading.humidity).toBeLessThanOrEqual(SIMULATION_DEFAULTS.humidity.max)
        }
      }),
      { numRuns: 100 },
    )
  })

  it('Property 4: the analog index stays in bounds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (seed) => {
        for (const reading of collectReadings(seededRng(seed), 10)) {
          expect(reading.mq135).toBeGreaterThanOrEqual(SIMULATION_DEFAULTS.mq135.min)
          expect(reading.mq135).toBeLessThanOrEqual(SIMULATION_DEFAULTS.mq135.max)
        }
      }),
      { numRuns: 100 },
    )
  })

  it('Property 5: boundary reversal invariants', () => {
    const scenarios = [
      { metric: 0, script: [...Array(13).fill(1), 2 / 3, 1, 1, 1], boundary: 900, direction: -1 },
      { metric: 0, script: [...Array(13).fill(0), 1 / 3, 0, 0, 0], boundary: 100, direction: 1 },
      { metric: 1, script: Array(30).fill(1), boundary: 40, direction: -1 },
      { metric: 2, script: [...Array(37).fill(1), 0.75, 1, 1], boundary: 95, direction: -1 },
    ] as const

    for (const scenario of scenarios) {
      let call = 0
      let metricCall = 0
      const rng = (): number => {
        const index = call++
        if (index % 3 !== scenario.metric) return 0.5
        return scenario.script[Math.min(metricCall++, scenario.script.length - 1)]
      }

      const readings = collectReadings(rng, scenario.script.length + 1)
      const values = readings.map((reading) =>
        reading[(['mq135', 'temperature', 'humidity'] as const)[scenario.metric]],
      )
      const boundaryIndex = values.indexOf(scenario.boundary)
      expect(boundaryIndex).toBeGreaterThan(-1)
      if (scenario.direction < 0) {
        expect(values[boundaryIndex + 1]).toBeLessThan(scenario.boundary)
      } else {
        expect(values[boundaryIndex + 1]).toBeGreaterThan(scenario.boundary)
      }
      for (let index = 1; index < values.length; index += 1) {
        expect(values[index]).not.toBe(values[index - 1])
      }
    }
  })

  it('derives sensor state from the warmup period', () => {
    const engine = createSimulationEngine()
    const states: string[] = []
    const subscription = engine.start({ intervalMs: 1000, rng: seededRng(7) }, (result) => {
      if (result.ok) states.push(result.data.sensorState)
    })
    vi.advanceTimersByTime(1000)
    expect(states[0]).toBe('WARMING_UP')
    vi.advanceTimersByTime(30_000)
    expect(states.at(-1)).toBe('AVAILABLE')
    subscription.unsubscribe()
  })

  it('surfaces tick errors and unexpected interruptions', () => {
    const engine = createSimulationEngine()
    const results: Array<{ ok: boolean; code?: string }> = []
    const subscription = engine.start(
      { intervalMs: 1000, rng: () => { throw new Error('rng failed') } },
      (result) => results.push(result.ok ? { ok: true } : { ok: false, code: result.error.code }),
    )
    vi.advanceTimersByTime(1000)
    expect(results[0]).toMatchObject({ ok: false, code: 'SUBSCRIPTION_TICK_ERROR' })
    subscription.unsubscribe()

    const results2: Array<{ ok: boolean; code?: string }> = []
    const subscription2 = engine.start(
      { intervalMs: 1000, rng: seededRng(1) },
      (result) => results2.push(result.ok ? { ok: true } : { ok: false, code: result.error.code }),
    )
    engine.interruptActiveSubscriptions()
    expect(results2).toEqual([{ ok: false, code: 'SUBSCRIPTION_INTERRUPTED' }])
    subscription2.unsubscribe()
  })
})

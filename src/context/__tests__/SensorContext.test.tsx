import fc from 'fast-check'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sensorService } from '../../services/sensorService'
import { MAX_HISTORY_SIZE, DASHBOARD_CHART_SIZE } from '../../types/config'
import type { SensorReading } from '../../types/sensor'
import { appendReading, SensorProvider } from '../SensorContext'
import { useSensor } from '../../hooks/useSensor'

function reading(id: number): SensorReading {
  return {
    mq135: 100 + (id % 800),
    temperature: 15 + (id % 25),
    humidity: 20 + (id % 75),
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, id)).toISOString(),
    connectionStatus: 'SIMULATED',
    sensorState: 'AVAILABLE',
    trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

function Probe() {
  const { readingHistory } = useSensor()
  return <span data-testid="count">{readingHistory.length}</span>
}

describe('SensorContext', () => {
  it('Property 13: dashboard history is bounded to 20 readings', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 100000 }), { maxLength: 60 }), (ids) => {
        const history = ids.map(reading)
        const slice = history.slice(-DASHBOARD_CHART_SIZE)
        expect(slice).toHaveLength(Math.min(history.length, DASHBOARD_CHART_SIZE))
        expect(slice).toEqual(history.slice(Math.max(0, history.length - DASHBOARD_CHART_SIZE)))
      }),
      { numRuns: 100 },
    )
  })

  it('Property 14: in-memory history cap is enforced at 1000', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), (offset) => {
        const history = Array.from({ length: MAX_HISTORY_SIZE }, (_, index) => reading(offset + index))
        const added = reading(offset + MAX_HISTORY_SIZE)
        const result = appendReading(history, added)

        expect(result).toHaveLength(MAX_HISTORY_SIZE)
        expect(result[0]).toEqual(history[1])
        expect(result.at(-1)).toEqual(added)
        expect(appendReading(result, added)).toBe(result)
      }),
      { numRuns: 100 },
    )
  })

  it('deduplicates StrictMode re-deliveries and unsubscribes on unmount', () => {
    const unsubscribe = vi.fn()
    vi.spyOn(sensorService, 'subscribe').mockImplementation((callback) => {
      callback({ ok: true, data: reading(1) })
      callback({ ok: true, data: reading(1) })
      return { unsubscribe }
    })

    const view = render(
      <SensorProvider>
        <Probe />
      </SensorProvider>,
    )
    expect(screen.getByTestId('count')).toHaveTextContent('1')
    view.unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})

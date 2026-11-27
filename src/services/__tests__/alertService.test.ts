import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AlertStatus } from '../../types/alert'
import type { SensorReading } from '../../types/sensor'
import { createAlertService } from '../alertService'

function reading(mq135: number, timestamp: string): SensorReading {
  return {
    mq135,
    temperature: 22.5,
    humidity: 50.5,
    timestamp,
    connectionStatus: 'SIMULATED',
    sensorState: 'AVAILABLE',
    trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
  }
}

const RANK: Record<AlertStatus, number> = { Active: 0, Acknowledged: 1, Recovered: 2 }

describe('alertService', () => {
  it('emits one warning and recovers the same alert', () => {
    const service = createAlertService()
    const first = service.evaluateReading(reading(600, '2026-01-01T12:00:00.000Z'))
    const second = service.evaluateReading(reading(650, '2026-01-01T12:00:01.000Z'))
    expect(first.ok && first.data).toHaveLength(1)
    expect(second.ok && second.data).toHaveLength(0)

    const recovery = service.evaluateReading(reading(100, '2026-01-01T12:00:02.000Z'))
    expect(recovery.ok && recovery.data[0]).toMatchObject({
      status: 'Recovered',
      recoveredAt: '2026-01-01T12:00:02.000Z',
    })

    const history = service.getAlerts()
    expect(history.ok && history.data).toHaveLength(1)
  })

  it('does not emit alerts when DHT11 values are unavailable', () => {
    const service = createAlertService()
    const unavailable = {
      ...reading(100, '2026-01-01T12:00:00.000Z'),
      temperature: null,
      humidity: null,
    } as unknown as SensorReading
    const result = service.evaluateReading(unavailable)
    expect(result.ok && result.data).toHaveLength(0)
  })

  it('acknowledges an active alert and records the time', () => {
    const service = createAlertService()
    const evaluated = service.evaluateReading(reading(600, '2026-01-01T12:00:00.000Z'))
    if (!evaluated.ok) throw new Error('unexpected failure')
    const id = evaluated.data[0].id

    expect(service.acknowledge(id).ok).toBe(true)
    const history = service.getAlerts()
    expect(history.ok && history.data[0]).toMatchObject({
      status: 'Acknowledged',
      acknowledgedAt: expect.any(String),
    })
    expect(service.acknowledge(id).ok).toBe(false)
  })

  it('Property 8: lifecycle transitions are valid and never regress', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 800 }),
        fc.constantFrom<AlertStatus>('Active', 'Acknowledged', 'Recovered'),
        (warning, initialStatus) => {
          const service = createAlertService()
          const triggered = service.evaluateReading(reading(warning + 1, '2026-01-01T12:00:00Z'))
          if (!triggered.ok || triggered.data.length === 0) return
          const alert = triggered.data[0]

          if (initialStatus !== 'Active') {
            expect(service.acknowledge(alert.id).ok).toBe(true)
          }
          if (initialStatus === 'Recovered') {
            expect(service.markRecovered(alert.sensorType).ok).toBe(true)
          }

          const history = service.getAlerts()
          if (!history.ok) throw new Error('unexpected failure')
          const before = history.data[0].status

          if (before === 'Active') expect(service.acknowledge(alert.id).ok).toBe(true)
          expect(service.acknowledge(alert.id).ok).toBe(false)
          expect(service.markRecovered(alert.sensorType).ok).toBe(true)
          const recovered = service.getAlerts()
          if (!recovered.ok) throw new Error('unexpected failure')

          expect(recovered.data[0].status).toBe('Recovered')
          expect(RANK[recovered.data[0].status]).toBeGreaterThanOrEqual(RANK[before])
        },
      ),
      { numRuns: 100 },
    )
  })
})

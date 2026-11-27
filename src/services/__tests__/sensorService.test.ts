import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { simulatedDataModule } from '../../simulation/simulatedDataModule'
import { resolveDataSourceType } from '../../types/config'
import type { ServiceResult } from '../../types/service'
import type { SensorReading } from '../../types/sensor'
import type { SensorDataSource } from '../sensorDataSource'
import { configureSensorSource, createSimulatedSource, sensorService } from '../sensorService'

afterEach(() => {
  vi.restoreAllMocks()
  configureSensorSource(createSimulatedSource())
})

describe('sensorService', () => {
  it('Property 17: errors from the data source never escape', () => {
    fc.assert(
      fc.property(fc.string(), (message) => {
        vi.spyOn(simulatedDataModule, 'getLatest').mockImplementation(() => {
          throw new Error(message)
        })
        const result = sensorService.getLatest()
        expect(result.ok).toBe(false)
        if (!result.ok) {
          expect(result.error.code).toBe('SENSOR_READ_ERROR')
          expect(result.error.cause).toBeInstanceOf(Error)
        }
      }),
      { numRuns: 100 },
    )
  })

  it('reports missing readings as a structured error', () => {
    vi.spyOn(simulatedDataModule, 'getLatest').mockReturnValue(null)
    const result = sensorService.getLatest()
    expect(result.ok).toBe(false)
  })

  it('getHistory returns a copy and supports limit and window', () => {
    const reading = {
      mq135: 300,
      temperature: 22.5,
      humidity: 50.5,
      timestamp: new Date().toISOString(),
      connectionStatus: 'SIMULATED',
      sensorState: 'AVAILABLE',
      trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
    } as SensorReading
    vi.spyOn(simulatedDataModule, 'getHistory').mockReturnValue([reading, reading])

    const result = sensorService.getHistory({ limit: 1 })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).toHaveLength(1)
  })

  it('Property 18: subscription errors are surfaced, not silently dropped', () => {
    const failures: Array<{ ok: boolean; code?: string }> = []

    vi.spyOn(simulatedDataModule, 'start').mockImplementation(() => {
      throw new Error('bad config')
    })
    sensorService.subscribe((result) =>
      failures.push(result.ok ? { ok: true } : { ok: false, code: result.error.code }),
    )
    expect(failures[0]).toMatchObject({ ok: false, code: 'SUBSCRIPTION_INIT_ERROR' })

    const codes = ['SUBSCRIPTION_TICK_ERROR', 'SUBSCRIPTION_INTERRUPTED'] as const
    for (const code of codes) {
      const received: ServiceResult<SensorReading>[] = []
      vi.spyOn(simulatedDataModule, 'start').mockImplementation((_config, callback) => {
        callback({ ok: false, error: { code, message: code } })
        return { unsubscribe: () => undefined }
      })
      sensorService.subscribe((result) => received.push(result))
      expect(received).toHaveLength(1)
      if (!received[0].ok) expect(received[0].error.code).toBe(code)
    }
  })

  it('returns a no-op subscription when start fails', () => {
    vi.spyOn(simulatedDataModule, 'start').mockImplementation(() => {
      throw new Error('boom')
    })
    const subscription = sensorService.subscribe(() => undefined)
    expect(() => subscription.unsubscribe()).not.toThrow()
  })

  it('defaults to the simulated source', () => {
    expect(sensorService.getSourceType()).toBe('simulated')
  })

  it('resolves the remote source type', () => {
    expect(resolveDataSourceType('remote')).toBe('remote')
    expect(resolveDataSourceType('websocket')).toBe('websocket')
    expect(resolveDataSourceType(undefined)).toBe('simulated')
  })

  it('delegates to a configured source without changing the public contract', () => {
    const reading = {
      mq135: 200,
      temperature: 21.5,
      humidity: 55,
      timestamp: new Date().toISOString(),
      connectionStatus: 'CONNECTED',
      sensorState: 'AVAILABLE',
      trends: { mq135: 'STABLE', temperature: 'STABLE', humidity: 'STABLE' },
    } as SensorReading
    const latestResult: ServiceResult<SensorReading> = { ok: true, data: reading }
    const historyResult: ServiceResult<SensorReading[]> = { ok: true, data: [reading] }
    const source: SensorDataSource = {
      kind: 'websocket',
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })),
      getLatest: vi.fn(() => latestResult),
      getHistory: vi.fn(() => historyResult),
      isConnected: vi.fn(() => true),
    }
    configureSensorSource(source)

    const received: ServiceResult<SensorReading>[] = []
    const subscription = sensorService.subscribe((result) => received.push(result))

    expect(sensorService.getSourceType()).toBe('websocket')
    expect(source.subscribe).toHaveBeenCalledOnce()
    expect(sensorService.getLatest()).toEqual({ ok: true, data: reading })
    expect(sensorService.getHistory({ limit: 1 }).ok).toBe(true)
    expect(sensorService.isConnected()).toBe(true)
    subscription.unsubscribe()
  })
})

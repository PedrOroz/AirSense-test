import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HistoryFetcher } from '../historyService'
import { createHistoryService } from '../historyService'

function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => String(body),
  } as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('historyService', () => {
  it('builds the readings URL with the requested filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ items: [], total: 0 }))
    vi.stubGlobal('fetch', fetchMock)
    const service = createHistoryService('http://localhost:8001', fetchMock as HistoryFetcher)

    const result = await service.getReadings({
      device_id: 'airsense-01',
      start: '2026-01-01T00:00:00.000Z',
      metric: 'temperature',
      limit: 25,
      offset: 50,
    })

    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8001/api/history/readings?device_id=airsense-01'
        + '&start=2026-01-01T00%3A00%3A00.000Z&metric=temperature&limit=25&offset=50',
    )
  })

  it('parses stats and keeps null values', async () => {
    const payload = {
      total_readings: 1,
      metrics: {
        mq135: { count: 1, avg: 200, min: 200, max: 200 },
        temperature: { count: 0, avg: null, min: null, max: null },
        humidity: { count: 0, avg: null, min: null, max: null },
      },
    }
    const service = createHistoryService('http://api', vi.fn().mockResolvedValue(response(payload)))
    const result = await service.getStats()
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.metrics.temperature.avg).toBeNull()
  })

  it('passes the device filter to the summary endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ total_readings: 0, devices: [] }))
    const service = createHistoryService('http://api', fetchMock as HistoryFetcher)
    await service.getSummary('airsense-02')
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api/api/history/summary?device_id=airsense-02',
    )
  })

  it('returns raw CSV text for the export endpoint', async () => {
    const csv = 'id,device_id\n1,airsense-01\n'
    const service = createHistoryService('http://api', vi.fn().mockResolvedValue(response(csv)))
    const result = await service.exportCsv()
    expect(result).toEqual({ ok: true, data: csv })
  })

  it('reports HTTP errors with the backend detail', async () => {
    const service = createHistoryService(
      'http://api',
      vi.fn().mockResolvedValue(response({ detail: 'start must not be after end' }, 400)),
    )
    const result = await service.getReadings()
    expect(result).toEqual({
      ok: false,
      error: { code: 'HTTP_400', message: 'start must not be after end' },
    })
  })

  it('reports transport failures without throwing', async () => {
    const service = createHistoryService(
      'http://api',
      vi.fn().mockRejectedValue(new Error('offline')),
    )
    const result = await service.getReadings()
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('HISTORY_REQUEST_ERROR')
  })
})

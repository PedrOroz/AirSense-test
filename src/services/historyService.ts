import type {
  HistoryPage,
  HistoryQueryParams,
  HistoryStats,
  HistorySummary,
} from '../types/history'
import type { ServiceResult } from '../types/service'

export type HistoryFetcher = typeof fetch

export interface HistoryService {
  getReadings(params?: HistoryQueryParams): Promise<ServiceResult<HistoryPage>>
  getStats(params?: HistoryQueryParams): Promise<ServiceResult<HistoryStats>>
  getSummary(deviceId?: string): Promise<ServiceResult<HistorySummary>>
  exportCsv(params?: HistoryQueryParams): Promise<ServiceResult<string>>
}

export function resolveHistoryApiUrl(): string {
  const raw = import.meta.env.VITE_API_URL
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim().replace(/\/$/, '')
  return 'http://localhost:8001'
}

function buildParams(params: HistoryQueryParams = {}): URLSearchParams {
  const search = new URLSearchParams()
  const entries: [string, string | number | undefined][] = [
    ['device_id', params.device_id],
    ['start', params.start],
    ['end', params.end],
    ['metric', params.metric],
    ['limit', params.limit],
    ['offset', params.offset],
  ]
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  return search
}

export function createHistoryService(
  baseUrl: string,
  fetcher: HistoryFetcher = fetch,
): HistoryService {
  async function request<T>(
    path: string,
    params: HistoryQueryParams,
    format: 'json' | 'text',
  ): Promise<ServiceResult<T>> {
    try {
      const query = buildParams(params).toString()
      const url = `${baseUrl}${path}${query ? `?${query}` : ''}`
      const response = await fetcher(url)
      if (!response.ok) {
        let message = `HTTP ${response.status}`
        try {
          const body: unknown = await response.json()
          if (
            typeof body === 'object' &&
            body !== null &&
            'detail' in body &&
            typeof body.detail === 'string'
          ) {
            message = body.detail
          }
        } catch {
          message = `HTTP ${response.status}`
        }
        return {
          ok: false,
          error: { code: `HTTP_${response.status}`, message },
        }
      }
      const data = format === 'json' ? await response.json() : await response.text()
      return { ok: true, data: data as T }
    } catch (cause) {
      return {
        ok: false,
        error: {
          code: 'HISTORY_REQUEST_ERROR',
          message: 'Could not reach the history API',
          cause,
        },
      }
    }
  }

  return {
    getReadings: (params = {}) => request<HistoryPage>('/api/history/readings', params, 'json'),
    getStats: (params = {}) => request<HistoryStats>('/api/history/stats', params, 'json'),
    getSummary: (deviceId) =>
      request<HistorySummary>('/api/history/summary', deviceId ? { device_id: deviceId } : {}, 'json'),
    exportCsv: (params = {}) => request<string>('/api/history/export', params, 'text'),
  }
}

export const historyService = createHistoryService(resolveHistoryApiUrl())

export function downloadCsv(csv: string, filename = 'airsense_history.csv'): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

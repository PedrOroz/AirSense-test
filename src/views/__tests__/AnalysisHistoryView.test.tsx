import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithContexts } from '../../test/renderWithContexts'
import type { HistoryPage, HistoryStats } from '../../types/history'
import { AnalysisView } from '../Analysis/AnalysisView'

const mocks = vi.hoisted(() => ({
  getReadings: vi.fn(),
  getStats: vi.fn(),
  exportCsv: vi.fn(),
  downloadCsv: vi.fn(),
  chartProps: [] as { data: { datasets: { data: (number | null)[] }[] } }[],
}))

vi.mock('../../services/historyService', () => ({
  historyService: {
    getReadings: mocks.getReadings,
    getStats: mocks.getStats,
    exportCsv: mocks.exportCsv,
  },
  downloadCsv: mocks.downloadCsv,
}))

vi.mock('react-chartjs-2', () => ({
  Line: (props: { data: { datasets: { data: (number | null)[] }[] } }) => {
    mocks.chartProps.push(props)
    return <div data-testid="line-chart" />
  },
}))

const page: HistoryPage = {
  items: [
    {
      id: 'reading-1',
      device_id: 'airsense-01',
      mq135_adc: 321,
      temperature_c: null,
      humidity_pct: null,
      measured_at: '2026-01-01T12:00:00.000Z',
      received_at: '2026-01-01T12:00:00.100Z',
      source: 'real',
    },
  ],
  total: 1,
  limit: 200,
  offset: 0,
  has_more: false,
}

const stats: HistoryStats = {
  device_id: null,
  start: null,
  end: null,
  total_readings: 1,
  first_measured_at: '2026-01-01T12:00:00.000Z',
  last_measured_at: '2026-01-01T12:00:00.000Z',
  metrics: {
    mq135: { count: 1, avg: 321, min: 321, max: 321 },
    temperature: { count: 0, avg: null, min: null, max: null },
    humidity: { count: 0, avg: null, min: null, max: null },
  },
}

describe('AnalysisView — pestaña Historial', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.chartProps.length = 0
    mocks.getReadings.mockResolvedValue({ ok: true, data: page })
    mocks.getStats.mockResolvedValue({ ok: true, data: stats })
    mocks.exportCsv.mockResolvedValue({ ok: true, data: 'id,device_id\n' })
  })

  it('mantiene la vista de tiempo real por defecto', () => {
    renderWithContexts(<AnalysisView />)
    expect(screen.getByRole('tab', { name: 'Tiempo real' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(mocks.getReadings).not.toHaveBeenCalled()
  })

  it('muestra lecturas históricas y estadísticas sin convertir null en cero', async () => {
    renderWithContexts(<AnalysisView />)
    fireEvent.click(screen.getByRole('tab', { name: 'Historial' }))

    await waitFor(() => expect(screen.getByText('Muestras: 1')).toBeInTheDocument())
    expect(screen.getByText('Promedio: 321')).toBeInTheDocument()
    expect(screen.getAllByText('Promedio: —')).toHaveLength(2)
    expect(mocks.chartProps).toHaveLength(3)
    expect(mocks.chartProps[1].data.datasets[0].data).toEqual([null])
    expect(mocks.chartProps[2].data.datasets[0].data).toEqual([null])
  })

  it('muestra estado vacío cuando no hay registros', async () => {
    mocks.getReadings.mockResolvedValue({
      ok: true,
      data: { ...page, items: [], total: 0 },
    })
    renderWithContexts(<AnalysisView />)
    fireEvent.click(screen.getByRole('tab', { name: 'Historial' }))
    expect(
      await screen.findByText('No hay lecturas históricas para los filtros seleccionados.'),
    ).toBeInTheDocument()
  })

  it('muestra errores de carga', async () => {
    mocks.getReadings.mockResolvedValue({
      ok: false,
      error: { code: 'HTTP_500', message: 'history query failed' },
    })
    renderWithContexts(<AnalysisView />)
    fireEvent.click(screen.getByRole('tab', { name: 'Historial' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('history query failed')
  })

  it('exporta CSV a través del servicio', async () => {
    renderWithContexts(<AnalysisView />)
    fireEvent.click(screen.getByRole('tab', { name: 'Historial' }))
    await waitFor(() => expect(mocks.getReadings).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }))
    await waitFor(() => expect(mocks.downloadCsv).toHaveBeenCalledWith('id,device_id\n'))
  })
})

import { useEffect, useMemo, useState } from 'react'
import { OverlayChart } from '../../components/OverlayChart/OverlayChart'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { SensorChart } from '../../components/SensorChart/SensorChart'
import { TimeFilterBar } from '../../components/TimeFilterBar/TimeFilterBar'
import { CHART_COLORS } from '../../constants/routes'
import { useSensor } from '../../hooks/useSensor'
import { downloadCsv, historyService } from '../../services/historyService'
import type { ChartDataset } from '../../types/chart'
import type { TimeWindow } from '../../types/config'
import type { HistoryMetric, HistoryPage, HistoryStats, HistoryQueryParams } from '../../types/history'
import { filterReadingsByWindow } from '../../utils/timeFilter'
import styles from './AnalysisView.module.css'

const METRIC_LABELS: Record<HistoryMetric, string> = {
  mq135: 'MQ-135 ADC',
  temperature: 'Temperatura',
  humidity: 'Humedad',
}

const PAGE_SIZE = 200

function datasetFor(
  label: string,
  values: (number | null)[],
  color: { line: string; fill: string },
): ChartDataset[] {
  return [{ label, data: values, borderColor: color.line, backgroundColor: color.fill }]
}

function formatStat(value: number | null): string {
  return value === null ? '—' : String(value)
}

function HistoricalPanel() {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [deviceId, setDeviceId] = useState('')
  const [metric, setMetric] = useState<HistoryMetric | ''>('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<HistoryPage | null>(null)
  const [stats, setStats] = useState<HistoryStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filters = useMemo<HistoryQueryParams>(
    () => ({
      start: start ? new Date(start).toISOString() : undefined,
      end: end ? new Date(end).toISOString() : undefined,
      device_id: deviceId.trim() || undefined,
      metric: metric || undefined,
      limit: PAGE_SIZE,
    }),
    [start, end, deviceId, metric],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    void Promise.all([
      historyService.getReadings({ ...filters, offset }),
      historyService.getStats(filters),
    ]).then(([readingsResult, statsResult]) => {
      if (!active) return
      if (!readingsResult.ok) {
        setError(readingsResult.error.message)
        setPage(null)
      } else {
        setPage(readingsResult.data)
      }
      if (statsResult.ok) setStats(statsResult.data)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [filters, offset])

  function applyFilters() {
    setOffset(0)
  }

  async function exportCsv() {
    const result = await historyService.exportCsv(filters)
    if (result.ok) downloadCsv(result.data)
    else setError(result.error.message)
  }

  const items = page?.items ?? []
  const labels = items.map((reading) => reading.measured_at)

  return (
    <section aria-label="Historial persistente">
      <div className={styles.controls}>
        <label>
          Desde
          <input
            type="datetime-local"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            type="datetime-local"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <label>
          Dispositivo
          <input
            value={deviceId}
            onChange={(event) => setDeviceId(event.target.value)}
            placeholder="Todos"
          />
        </label>
        <label>
          Métrica
          <select
            value={metric}
            onChange={(event) => setMetric(event.target.value as HistoryMetric | '')}
          >
            <option value="">Todas</option>
            {(Object.keys(METRIC_LABELS) as HistoryMetric[]).map((value) => (
              <option key={value} value={value}>
                {METRIC_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={applyFilters}>
          Aplicar filtros
        </button>
        <button type="button" onClick={() => void exportCsv()}>
          Exportar CSV
        </button>
      </div>

      {error !== null && <p role="alert">{error}</p>}
      {loading && <p role="status">Cargando historial…</p>}

      {!loading && error === null && items.length === 0 && (
        <EmptyState message="No hay lecturas históricas para los filtros seleccionados." />
      )}

      {!loading && stats !== null && (
        <div className={styles.stats} aria-label="Estadísticas históricas">
          <div className={styles.statBlock}>
            <strong>Período</strong>
            <span>Primera: {stats.first_measured_at ?? '—'}</span>
            <span>Última: {stats.last_measured_at ?? '—'}</span>
            <span>Total: {stats.total_readings}</span>
          </div>
          {(Object.keys(METRIC_LABELS) as HistoryMetric[]).map((name) => {
            const values = stats.metrics[name]
            return (
              <div key={name} className={styles.statBlock}>
                <strong>{METRIC_LABELS[name]}</strong>
                <span>Muestras: {values?.count ?? 0}</span>
                <span>Promedio: {formatStat(values?.avg ?? null)}</span>
                <span>Mínimo: {formatStat(values?.min ?? null)}</span>
                <span>Máximo: {formatStat(values?.max ?? null)}</span>
              </div>
            )
          })}
        </div>
      )}

      {items.length > 0 && (
        <div className={styles.charts}>
          <SensorChart
            datasets={datasetFor(
              'MQ-135 ADC',
              items.map((reading) => reading.mq135_adc),
              CHART_COLORS.mq135,
            )}
            labels={labels}
            title="Índice analógico MQ-135 (histórico)"
            ariaLabel="Gráfico histórico del índice analógico del sensor MQ-135"
          />
          <SensorChart
            datasets={datasetFor(
              'Temperatura',
              items.map((reading) => reading.temperature_c),
              CHART_COLORS.temperature,
            )}
            labels={labels}
            title="Temperatura (histórico)"
            ariaLabel="Gráfico histórico de temperatura"
          />
          <SensorChart
            datasets={datasetFor(
              'Humedad',
              items.map((reading) => reading.humidity_pct),
              CHART_COLORS.humidity,
            )}
            labels={labels}
            title="Humedad (histórico)"
            ariaLabel="Gráfico histórico de humedad"
          />
        </div>
      )}

      {page?.has_more && (
        <button type="button" onClick={() => setOffset((value) => value + PAGE_SIZE)}>
          Cargar más
        </button>
      )}
    </section>
  )
}

function RealtimePanel() {
  const { readingHistory } = useSensor()
  const [window, setWindow] = useState<TimeWindow>('30min')
  const [showOverlay, setShowOverlay] = useState(false)

  if (readingHistory.length === 0) {
    return <EmptyState message="No hay lecturas disponibles todavía." />
  }

  const filtered = filterReadingsByWindow(readingHistory, window)
  if (filtered.length === 0) {
    return <EmptyState message="No hay lecturas en la ventana seleccionada." />
  }

  const labels = filtered.map((reading) => reading.timestamp)
  const mq135 = datasetFor('MQ-135 ADC', filtered.map((r) => r.mq135), CHART_COLORS.mq135)
  const temperature = datasetFor(
    'Temperatura',
    filtered.map((r) => r.temperature),
    CHART_COLORS.temperature,
  )
  const humidity = datasetFor(
    'Humedad',
    filtered.map((r) => r.humidity),
    CHART_COLORS.humidity,
  )

  return (
    <section aria-label="Lecturas en tiempo real">
      <TimeFilterBar selected={window} onChange={setWindow} />
      <button type="button" aria-pressed={showOverlay} onClick={() => setShowOverlay((v) => !v)}>
        Overlay
      </button>
      <div className={styles.charts}>
        <SensorChart
          datasets={mq135}
          labels={labels}
          title="Índice analógico MQ-135"
          ariaLabel="Gráfico del índice analógico del sensor MQ-135"
        />
        <SensorChart
          datasets={temperature}
          labels={labels}
          title="Temperatura"
          ariaLabel="Gráfico de temperatura"
        />
        <SensorChart
          datasets={humidity}
          labels={labels}
          title="Humedad"
          ariaLabel="Gráfico de humedad"
        />
        {showOverlay && (
          <OverlayChart
            datasets={[...mq135, ...temperature, ...humidity]}
            labels={labels}
            title="Comparativa de métricas"
            ariaLabel="Gráfico superpuesto de índice analógico, temperatura y humedad"
          />
        )}
      </div>
    </section>
  )
}

export function AnalysisView() {
  const [tab, setTab] = useState<'realtime' | 'history'>('realtime')

  return (
    <div className={styles.analysis}>
      <h1>Análisis</h1>
      <div role="tablist" aria-label="Tipo de análisis">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'realtime'}
          onClick={() => setTab('realtime')}
        >
          Tiempo real
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          onClick={() => setTab('history')}
        >
          Historial
        </button>
      </div>
      {tab === 'realtime' ? <RealtimePanel /> : <HistoricalPanel />}
    </div>
  )
}

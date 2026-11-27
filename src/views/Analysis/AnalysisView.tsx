import { useState } from 'react'
import { OverlayChart } from '../../components/OverlayChart/OverlayChart'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { SensorChart } from '../../components/SensorChart/SensorChart'
import { TimeFilterBar } from '../../components/TimeFilterBar/TimeFilterBar'
import { CHART_COLORS } from '../../constants/routes'
import { useSensor } from '../../hooks/useSensor'
import type { ChartDataset } from '../../types/chart'
import type { TimeWindow } from '../../types/config'
import { filterReadingsByWindow } from '../../utils/timeFilter'
import styles from './AnalysisView.module.css'

function datasetFor(
  label: string,
  values: number[],
  color: { line: string; fill: string },
): ChartDataset[] {
  return [{ label, data: values, borderColor: color.line, backgroundColor: color.fill }]
}

export function AnalysisView() {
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
    <div className={styles.analysis}>
      <h1>Análisis</h1>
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
    </div>
  )
}

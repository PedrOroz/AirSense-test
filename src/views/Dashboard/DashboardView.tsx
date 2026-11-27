import { EXPERIMENTAL_ADC_THRESHOLDS, DASHBOARD_CHART_SIZE } from '../../types/config'
import type { ChartDataset } from '../../types/chart'
import type { Severity, SensorType } from '../../types/alert'
import { useAlerts } from '../../hooks/useAlerts'
import { useSensor } from '../../hooks/useSensor'
import { CHART_COLORS } from '../../constants/routes'
import { AlertList } from '../../components/AlertList/AlertList'
import { AnalogIndexLabel } from '../../components/AnalogIndexLabel/AnalogIndexLabel'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { MetricCard } from '../../components/MetricCard/MetricCard'
import { SensorChart } from '../../components/SensorChart/SensorChart'
import { SensorStateBadge } from '../../components/SensorStateBadge/SensorStateBadge'
import styles from './DashboardView.module.css'

function currentSeverity(
  sensor: SensorType,
  alerts: Array<{ sensorType: SensorType; severity: Severity; status: string }>,
): Severity | undefined {
  return alerts.find(
    (alert) => alert.sensorType === sensor && alert.status !== 'Recovered',
  )?.severity
}

export function DashboardView() {
  const { latestReading, readingHistory } = useSensor()
  const { alerts } = useAlerts()

  if (!latestReading) {
    return <EmptyState message="Aún no hay lecturas. Aparecerán cuando el sensor empiece a transmitir." />
  }

  const visible = readingHistory.slice(-DASHBOARD_CHART_SIZE)
  const labels = visible.map((reading) => reading.timestamp)
  const datasets: ChartDataset[] = [
    {
      label: 'MQ-135 ADC',
      data: visible.map((reading) => reading.mq135),
      borderColor: CHART_COLORS.mq135.line,
      backgroundColor: CHART_COLORS.mq135.fill,
    },
    {
      label: 'Temperatura',
      data: visible.map((reading) => reading.temperature),
      borderColor: CHART_COLORS.temperature.line,
      backgroundColor: CHART_COLORS.temperature.fill,
    },
    {
      label: 'Humedad',
      data: visible.map((reading) => reading.humidity),
      borderColor: CHART_COLORS.humidity.line,
      backgroundColor: CHART_COLORS.humidity.fill,
    },
  ]

  return (
    <div className={styles.dashboard}>
      <h1>Dashboard</h1>
      <div className={styles.status}>
        <SensorStateBadge state={latestReading.sensorState} />
        <AnalogIndexLabel
          reading={latestReading.mq135}
          thresholds={EXPERIMENTAL_ADC_THRESHOLDS}
        />
      </div>
      <div className={styles.metrics}>
        <MetricCard
          label="MQ-135 ADC"
          value={latestReading.mq135}
          unit="índice"
          severity={currentSeverity('MQ135', alerts)}
          trend={latestReading.trends.mq135}
        />
        <MetricCard
          label="Temperatura"
          value={latestReading.temperature ?? 'N/D'}
          unit="°C"
          severity={currentSeverity('Temperature', alerts)}
          trend={latestReading.trends.temperature}
        />
        <MetricCard
          label="Humedad"
          value={latestReading.humidity ?? 'N/D'}
          unit="%"
          severity={currentSeverity('Humidity', alerts)}
          trend={latestReading.trends.humidity}
        />
      </div>
      <SensorChart
        datasets={datasets}
        labels={labels}
        title="Evolución de las últimas 20 lecturas"
        ariaLabel="Gráfico de índice analógico, temperatura y humedad"
      />
      <section aria-labelledby="recent-alerts">
        <h2 id="recent-alerts">Últimas alertas</h2>
        <AlertList alerts={alerts.slice(0, 10)} />
      </section>
    </div>
  )
}

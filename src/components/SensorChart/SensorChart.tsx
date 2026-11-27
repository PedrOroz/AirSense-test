import { Line } from 'react-chartjs-2'
import type { ChartDataset as ChartJsDataset } from 'chart.js'
import type { ChartDataset } from '../../types/chart'
import { formatTimestamp } from '../../utils/formatters'
import styles from './SensorChart.module.css'

export interface SensorChartProps {
  datasets: ChartDataset[]
  labels: string[]
  title: string
  ariaLabel: string
  height?: number
}

export function SensorChart({ datasets, labels, title, ariaLabel }: SensorChartProps) {
  const chartData = {
    labels: labels.map(formatTimestamp),
    datasets: datasets.map(
      (dataset): ChartJsDataset<'line'> => ({
        label: dataset.label,
        data: dataset.data,
        borderColor: dataset.borderColor,
        backgroundColor: dataset.backgroundColor,
        borderDash: dataset.borderDash,
        pointRadius: 0,
        tension: 0.2,
      }),
    ),
  }

  return (
    <div className={styles.wrapper} role="img" aria-label={ariaLabel}>
      <h2>{title}</h2>
      <div className={styles.canvas}>
        <Line
          data={chartData}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: { legend: { display: true } },
            scales: { x: { ticks: { maxTicksLimit: 8 } } },
          }}
        />
      </div>
    </div>
  )
}

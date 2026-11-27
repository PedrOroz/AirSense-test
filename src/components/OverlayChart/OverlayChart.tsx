import { Line } from 'react-chartjs-2'
import type { ChartDataset as ChartJsDataset } from 'chart.js'
import type { ChartDataset } from '../../types/chart'
import { formatTimestamp } from '../../utils/formatters'
import styles from './OverlayChart.module.css'

export interface OverlayChartProps {
  datasets: ChartDataset[]
  labels: string[]
  title: string
  ariaLabel: string
}

const DASH_PATTERNS = [
  undefined,
  [6, 4],
  [2, 3],
  [10, 4, 2, 4],
  [4, 2, 1, 2],
]

export function OverlayChart({ datasets, labels, title, ariaLabel }: OverlayChartProps) {
  const chartData = {
    labels: labels.map(formatTimestamp),
    datasets: datasets.map(
      (dataset, index): ChartJsDataset<'line'> => ({
        label: dataset.label,
        data: dataset.data,
        borderColor: dataset.borderColor,
        backgroundColor: dataset.backgroundColor,
        borderDash: dataset.borderDash ?? DASH_PATTERNS[index % DASH_PATTERNS.length],
        pointRadius: 0,
      }),
    ),
  }

  return (
    <div className={styles.wrapper} role="img" aria-label={ariaLabel}>
      <h2>{title}</h2>
      <div className={styles.canvas}>
        <Line
          data={chartData}
          options={{ responsive: true, maintainAspectRatio: false, animation: false }}
        />
      </div>
    </div>
  )
}

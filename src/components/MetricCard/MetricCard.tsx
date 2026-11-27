import type { Severity } from '../../types/alert'
import type { Trend } from '../../types/sensor'
import { TrendIndicator } from '../TrendIndicator/TrendIndicator'
import styles from './MetricCard.module.css'

export interface MetricCardProps {
  label: string
  value: number | string
  unit: string
  severity?: Severity
  trend?: Trend
  'data-testid'?: string
}

export function MetricCard({ label, value, unit, severity, trend, ...rest }: MetricCardProps) {
  return (
    <article className={`${styles.card} ${severity ? styles[severity] : ''}`} {...rest}>
      <h2 className={styles.label}>{label}</h2>
      <p className={styles.value}>
        {value} <span className={styles.unit}>{unit}</span>
      </p>
      {trend && <TrendIndicator trend={trend} metricName={label} />}
      {severity && <span className={styles.severityText}>{severity}</span>}
    </article>
  )
}

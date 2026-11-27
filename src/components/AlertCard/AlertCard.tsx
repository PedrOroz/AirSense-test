import { AlertTriangle, Info } from 'lucide-react'
import type { Alert, Severity } from '../../types/alert'
import { formatTimestamp } from '../../utils/formatters'
import styles from './AlertCard.module.css'

export interface AlertCardProps {
  alert: Alert
  onAcknowledge?: (id: string) => void
  'data-testid'?: string
}

const SEVERITY_ICON = {
  Info: Info,
  Warning: AlertTriangle,
  Critical: AlertTriangle,
} as const

const SEVERITY_LABEL: Record<Severity, string> = {
  Info: 'Info',
  Warning: 'Warning',
  Critical: 'Critical',
}

export function AlertCard({ alert, onAcknowledge, ...rest }: AlertCardProps) {
  const Icon = SEVERITY_ICON[alert.severity]

  return (
    <article className={`${styles.card} ${styles[alert.severity]}`} {...rest}>
      <div className={styles.head}>
        <Icon size={18} aria-hidden="true" />
        <strong>{SEVERITY_LABEL[alert.severity]}</strong>
        <time>{formatTimestamp(alert.timestamp)}</time>
      </div>
      <p>{alert.recommendation}</p>
      <p className={styles.meta}>
        {alert.sensorType} · {alert.status}
      </p>
      {alert.acknowledgedAt && (
        <p className={styles.meta}>Confirmada: {formatTimestamp(alert.acknowledgedAt)}</p>
      )}
      {alert.recoveredAt && (
        <p className={styles.meta}>Recuperada: {formatTimestamp(alert.recoveredAt)}</p>
      )}
      {alert.status === 'Active' && onAcknowledge && (
        <button type="button" onClick={() => onAcknowledge(alert.id)}>
          Acknowledge
        </button>
      )}
    </article>
  )
}

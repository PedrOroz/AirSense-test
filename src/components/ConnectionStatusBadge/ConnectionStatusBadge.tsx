import styles from './ConnectionStatusBadge.module.css'
import type { ConnectionStatus } from '../../types/sensor'

export interface ConnectionStatusBadgeProps {
  status: ConnectionStatus
}

const LABELS: Record<ConnectionStatus, string> = {
  CONNECTED: 'Conectado',
  SIMULATED: 'Simulado',
  DISCONNECTED: 'Desconectado',
}

export function ConnectionStatusBadge({ status }: ConnectionStatusBadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[status]}`} aria-label={`Estado: ${LABELS[status]}`}>
      {LABELS[status]}
    </span>
  )
}

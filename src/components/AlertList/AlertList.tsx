import type { Alert } from '../../types/alert'
import { AlertCard } from '../AlertCard/AlertCard'

export interface AlertListProps {
  alerts: Alert[]
  maxItems?: number
  onAcknowledge?: (id: string) => void
}

export function AlertList({ alerts, maxItems, onAcknowledge }: AlertListProps) {
  const visible = maxItems === undefined ? alerts : alerts.slice(0, maxItems)

  return (
    <ol aria-label="Alertas recientes">
      {visible.map((alert) => (
        <li key={alert.id}>
          <AlertCard alert={alert} onAcknowledge={onAcknowledge} />
        </li>
      ))}
    </ol>
  )
}

import { useState } from 'react'
import { AlertCard } from '../../components/AlertCard/AlertCard'
import { AlertStatusFilterBar } from '../../components/AlertStatusFilterBar/AlertStatusFilterBar'
import type { AlertStatusSelection } from '../../components/AlertStatusFilterBar/AlertStatusFilterBar'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { SeverityFilterBar } from '../../components/SeverityFilterBar/SeverityFilterBar'
import type { SeveritySelection } from '../../components/SeverityFilterBar/SeverityFilterBar'
import { useAlerts } from '../../hooks/useAlerts'
import type { Alert } from '../../types/alert'

export function filterBySeverity(alerts: Alert[], severity: SeveritySelection): Alert[] {
  if (severity === 'ALL') return alerts.slice()
  return alerts.filter((alert) => alert.severity === severity)
}

export function filterByStatus(alerts: Alert[], status: AlertStatusSelection): Alert[] {
  if (status === 'ALL') return alerts.slice()
  return alerts.filter((alert) => alert.status === status)
}

export function AlertsView() {
  const { alerts, acknowledge } = useAlerts()
  const [severity, setSeverity] = useState<SeveritySelection>('ALL')
  const [status, setStatus] = useState<AlertStatusSelection>('ALL')

  if (alerts.length === 0) {
    return <EmptyState message="No hay alertas en esta sesión." />
  }

  const filtered = filterByStatus(filterBySeverity(alerts, severity), status).sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  )

  return (
    <section aria-labelledby="alerts-title">
      <h1 id="alerts-title">Alertas</h1>
      <SeverityFilterBar selected={severity} onChange={setSeverity} />
      <AlertStatusFilterBar selected={status} onChange={setStatus} />
      {filtered.length === 0 ? (
        <EmptyState message="No hay alertas que coincidan con los filtros." />
      ) : (
        <ol aria-label="Alertas filtradas">
          {filtered.map((alert) => (
            <li key={alert.id}>
              <AlertCard alert={alert} onAcknowledge={acknowledge} />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

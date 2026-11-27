import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { alertService } from '../services/alertService'
import { SensorContext } from './SensorContext'
import type { Alert } from '../types/alert'
import type { ServiceError } from '../types/service'

export interface AlertContextValue {
  alerts: Alert[]
  unacknowledgedCount: number
  acknowledge: (id: string) => void
  error: ServiceError | null
}

export const AlertContext = createContext<AlertContextValue | null>(null)

/** Merge emitted alerts by id so StrictMode double-invocation cannot duplicate them. */
export function mergeAlerts(current: Alert[], incoming: Alert[]): Alert[] {
  const next = current.slice()
  for (const alert of incoming) {
    const index = next.findIndex((item) => item.id === alert.id)
    if (index >= 0) next[index] = alert
    else next.unshift(alert)
  }
  return next
}

export function AlertProvider({ children }: { children: ReactNode }) {
  const sensor = useContext(SensorContext)
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [error, setError] = useState<ServiceError | null>(null)

  useEffect(() => {
    const reading = sensor?.latestReading
    if (!reading) return

    const result = alertService.evaluateReading(reading)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setAlerts((current) => mergeAlerts(current, result.data))
    setError(null)
  }, [sensor?.latestReading])

  const acknowledge = useCallback((id: string) => {
    const result = alertService.acknowledge(id)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setAlerts((current) =>
      current.map((alert) =>
        alert.id === id && alert.status === 'Active'
          ? { ...alert, status: 'Acknowledged', acknowledgedAt: new Date().toISOString() }
          : alert,
      ),
    )
  }, [])

  const value = useMemo<AlertContextValue>(
    () => ({
      alerts,
      unacknowledgedCount: alerts.filter((alert) => alert.status === 'Active').length,
      acknowledge,
      error,
    }),
    [alerts, acknowledge, error],
  )

  return <AlertContext.Provider value={value}>{children}</AlertContext.Provider>
}

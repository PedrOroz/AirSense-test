import { createContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { MAX_HISTORY_SIZE } from '../types/config'
import type { ConnectionStatus, SensorReading } from '../types/sensor'
import type { ServiceError } from '../types/service'
import {
  configureSensorSource,
  resolveSensorSource,
  sensorService,
} from '../services/sensorService'

configureSensorSource(resolveSensorSource())

export interface SensorContextValue {
  latestReading: SensorReading | null
  readingHistory: SensorReading[]
  connectionStatus: ConnectionStatus
  isLoading: boolean
  error: ServiceError | null
}

export const SensorContext = createContext<SensorContextValue | null>(null)

/** Append a reading, evicting the oldest entry before hitting the cap. */
export function appendReading(history: SensorReading[], reading: SensorReading): SensorReading[] {
  if (history.some((item) => item.timestamp === reading.timestamp)) return history
  const next = history.length >= MAX_HISTORY_SIZE ? history.slice(1) : history.slice()
  next.push(reading)
  return next
}

export function SensorProvider({ children }: { children: ReactNode }) {
  const sourceType = sensorService.getSourceType()
  const [latestReading, setLatestReading] = useState<SensorReading | null>(null)
  const [readingHistory, setReadingHistory] = useState<SensorReading[]>([])
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    sourceType === 'simulated' ? 'SIMULATED' : 'DISCONNECTED',
  )
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<ServiceError | null>(null)

  useEffect(() => {
    const subscription = sensorService.subscribe((result) => {
      if (!result.ok) {
        setError(result.error)
        setIsLoading(false)
        if (
          (sourceType === 'websocket' || sourceType === 'remote') &&
          !sensorService.isConnected()
        ) {
          setConnectionStatus('DISCONNECTED')
        }
        return
      }
      setLatestReading(result.data)
      setConnectionStatus(result.data.connectionStatus)
      setReadingHistory((history) => appendReading(history, result.data))
      setError(null)
      setIsLoading(false)
    })
    return () => subscription.unsubscribe()
  }, [])

  const value = useMemo<SensorContextValue>(
    () => ({ latestReading, readingHistory, connectionStatus, isLoading, error }),
    [latestReading, readingHistory, connectionStatus, isLoading, error],
  )

  return <SensorContext.Provider value={value}>{children}</SensorContext.Provider>
}


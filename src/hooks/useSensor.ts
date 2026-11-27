import { useContext } from 'react'
import { SensorContext } from '../context/SensorContext'
import type { SensorContextValue } from '../context/SensorContext'

export function useSensor(): SensorContextValue {
  const context = useContext(SensorContext)
  if (!context) throw new Error('useSensor must be used inside SensorProvider')
  return context
}

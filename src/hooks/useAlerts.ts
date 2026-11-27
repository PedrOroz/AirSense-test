import { useContext } from 'react'
import { AlertContext } from '../context/AlertContext'
import type { AlertContextValue } from '../context/AlertContext'

export function useAlerts(): AlertContextValue {
  const context = useContext(AlertContext)
  if (!context) throw new Error('useAlerts must be used inside AlertProvider')
  return context
}

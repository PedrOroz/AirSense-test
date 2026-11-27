import { useEffect, useState } from 'react'
import { Menu } from 'lucide-react'
import type { ConnectionStatus, SensorState } from '../../types/sensor'
import { ConnectionStatusBadge } from '../ConnectionStatusBadge/ConnectionStatusBadge'
import styles from './AppHeader.module.css'

export interface AppHeaderProps {
  connectionStatus: ConnectionStatus
  sensorState: SensorState
  isSidebarOpen: boolean
  onToggleSidebar: () => void
}

export function AppHeader({
  connectionStatus,
  sensorState,
  isSidebarOpen,
  onToggleSidebar,
}: AppHeaderProps) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const date = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' }).format(now)
  const time = new Intl.DateTimeFormat('es-ES', { timeStyle: 'short' }).format(now)

  return (
    <header className={styles.header}>
      <button
        type="button"
        className={styles.menuButton}
        aria-label="Abrir navegación"
        aria-expanded={isSidebarOpen}
        aria-controls="sidebar"
        onClick={onToggleSidebar}
      >
        <Menu size={20} aria-hidden="true" />
      </button>
      <div className={styles.identity}>
        <strong>AirSense</strong>
        <span className={styles.state}>{sensorState}</span>
      </div>
      <div className={styles.meta}>
        <ConnectionStatusBadge status={connectionStatus} />
        <time className={styles.clock}>{`${date} · ${time}`}</time>
      </div>
    </header>
  )
}

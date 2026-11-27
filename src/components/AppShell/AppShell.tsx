import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AppHeader } from '../AppHeader/AppHeader'
import { Sidebar } from '../Sidebar/Sidebar'
import { SimulatedBanner } from '../SimulatedBanner/SimulatedBanner'
import { ROUTES } from '../../constants/routes'
import { useSensor } from '../../hooks/useSensor'
import styles from './AppShell.module.css'

export function AppShell() {
  const { connectionStatus, latestReading } = useSensor()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)

  return (
    <div
      className={`${styles.shell} ${isCollapsed ? styles.collapsed : ''}`}
    >
      <div className={styles.headerArea}>
        <AppHeader
          connectionStatus={connectionStatus}
          sensorState={latestReading?.sensorState ?? 'DISCONNECTED'}
          isSidebarOpen={isMobileOpen}
          onToggleSidebar={() => setIsMobileOpen((open) => !open)}
        />
      </div>
      <div className={styles.bannerArea}>
        <SimulatedBanner connectionStatus={connectionStatus} />
      </div>
      <div className={styles.sidebarArea}>
        <Sidebar
          routes={ROUTES}
          isCollapsed={isCollapsed}
          onToggle={() => setIsCollapsed((collapsed) => !collapsed)}
          isMobileOpen={isMobileOpen}
          onCloseMobile={() => setIsMobileOpen(false)}
        />
      </div>
      <main className={styles.mainArea}>
        <Outlet />
      </main>
    </div>
  )
}

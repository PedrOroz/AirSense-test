import { Info } from 'lucide-react'
import type { ConnectionStatus } from '../../types/sensor'
import styles from './SimulatedBanner.module.css'

export interface SimulatedBannerProps {
  connectionStatus: ConnectionStatus
}

export function SimulatedBanner({ connectionStatus }: SimulatedBannerProps) {
  if (connectionStatus !== 'SIMULATED') return null

  return (
    <div className={styles.banner} role="status">
      <Info size={18} aria-hidden="true" />
      <span>
        Datos simulados: las lecturas se generan en el navegador y no proceden de sensores reales.
      </span>
    </div>
  )
}

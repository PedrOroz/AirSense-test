import { CheckCircle2, CircleSlash, Timer } from 'lucide-react'
import type { SensorState } from '../../types/sensor'

export interface SensorStateBadgeProps {
  state: SensorState
  'aria-label'?: string
}

const CONFIG: Record<SensorState, { label: string; icon: typeof Timer }> = {
  WARMING_UP: { label: 'Calentando', icon: Timer },
  AVAILABLE: { label: 'Disponible', icon: CheckCircle2 },
  DISCONNECTED: { label: 'Desconectado', icon: CircleSlash },
}

export function SensorStateBadge({ state, ...rest }: SensorStateBadgeProps) {
  const { label, icon: Icon } = CONFIG[state]
  return (
    <span {...rest} aria-label={rest['aria-label'] ?? `Sensor: ${label}`}>
      <Icon size={16} aria-hidden="true" /> {label}
    </span>
  )
}

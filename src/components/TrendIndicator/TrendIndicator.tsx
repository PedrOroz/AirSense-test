import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { Trend } from '../../types/sensor'

export interface TrendIndicatorProps {
  trend: Trend
  metricName: string
}

const CONFIG = {
  INCREASING: { label: 'En aumento', icon: ArrowUpRight },
  STABLE: { label: 'Estable', icon: Minus },
  DECREASING: { label: 'En descenso', icon: ArrowDownRight },
} as const

export function TrendIndicator({ trend, metricName }: TrendIndicatorProps) {
  const { label, icon: Icon } = CONFIG[trend]
  return (
    <span aria-label={`${metricName}: ${label}`}>
      <Icon size={16} aria-hidden="true" /> {label}
    </span>
  )
}

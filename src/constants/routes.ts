import { BarChart2, Bell, BookOpen, Info, LayoutDashboard, MessageCircle } from 'lucide-react'
import type { RouteConfig } from '../types/config'

export const ROUTES: RouteConfig[] = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/analysis', label: 'Análisis', icon: BarChart2 },
  { path: '/alerts', label: 'Alertas', icon: Bell },
  { path: '/assistant', label: 'Asistente', icon: MessageCircle },
  { path: '/knowledge', label: 'Conocimiento', icon: BookOpen },
  { path: '/about', label: 'Acerca de', icon: Info },
]

export const CHART_COLORS = {
  mq135: { line: 'var(--color-forest-green)', fill: 'var(--color-soft-green)' },
  temperature: { line: 'var(--color-warning)', fill: 'var(--color-cream)' },
  humidity: { line: 'var(--color-natural-green)', fill: 'var(--color-soft-green)' },
} as const

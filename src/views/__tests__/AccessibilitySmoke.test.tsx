import { render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { describe, expect, it, vi } from 'vitest'
import type { ComponentType } from 'react'
import { AlertCard } from '../../components/AlertCard/AlertCard'
import { makeAlert, makeReadingHistory } from '../../test/fixtures'
import { renderWithContexts } from '../../test/renderWithContexts'
import type { AlertContextValue } from '../../context/AlertContext'
import type { SensorContextValue } from '../../context/SensorContext'
import type { Severity } from '../../types/alert'
import { AboutView } from '../About/AboutView'
import { AlertsView } from '../Alerts/AlertsView'
import { AnalysisView } from '../Analysis/AnalysisView'
import { AssistantView } from '../Assistant/AssistantView'
import { DashboardView } from '../Dashboard/DashboardView'
import { KnowledgeCenterView } from '../KnowledgeCenter/KnowledgeCenterView'

vi.mock('react-chartjs-2', () => ({
  Line: () => <div />,
}))

const history = makeReadingHistory(5)
const sensor: Partial<SensorContextValue> = {
  latestReading: history[history.length - 1],
  readingHistory: history,
  connectionStatus: 'SIMULATED',
}
const alerts: Partial<AlertContextValue> = {
  alerts: [makeAlert()],
  unacknowledgedCount: 1,
}

const VIEWS: Array<[string, ComponentType]> = [
  ['Dashboard', DashboardView],
  ['Analysis', AnalysisView],
  ['Alerts', AlertsView],
  ['Assistant', AssistantView],
  ['KnowledgeCenter', KnowledgeCenterView],
  ['About', AboutView],
]

describe('Accesibilidad de las vistas', () => {
  it.each(VIEWS)('%s no tiene violaciones WCAG 2.1 AA', async (_name, View) => {
    const { container } = renderWithContexts(<View />, { sensor, alerts })
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Accesibilidad de severidad', () => {
  it.each<Severity>(['Info', 'Warning', 'Critical'])(
    '%s usa icono y etiqueta visible, no solo color',
    (severity) => {
      const { container } = render(<AlertCard alert={makeAlert({ severity })} />)
      expect(container.querySelector('svg')).toBeInTheDocument()
      expect(screen.getByText(severity)).toBeInTheDocument()
    },
  )
})

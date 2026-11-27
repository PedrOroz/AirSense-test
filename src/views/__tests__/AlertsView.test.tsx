import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import fc from 'fast-check'
import { makeAlert } from '../../test/fixtures'
import { renderWithContexts } from '../../test/renderWithContexts'
import type { Alert, AlertStatus, Severity } from '../../types/alert'
import { AlertsView, filterBySeverity, filterByStatus } from '../Alerts/AlertsView'

describe('Alert filters', () => {
  it('Property 15: el filtro de severidad es completo y exclusivo', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<Severity>('Info', 'Warning', 'Critical'), {
          maxLength: 12,
        }),
        fc.constantFrom<'ALL' | Severity>('ALL', 'Info', 'Warning', 'Critical'),
        (severities, selected) => {
          const alerts: Alert[] = severities.map((severity, index) =>
            makeAlert({ id: `a-${index}`, severity }),
          )
          const result = filterBySeverity(alerts, selected)
          const expected =
            selected === 'ALL' ? alerts : alerts.filter((alert) => alert.severity === selected)
          expect(result.map((alert) => alert.id).sort()).toEqual(
            expected.map((alert) => alert.id).sort(),
          )
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 16: el filtro de estado es completo y exclusivo', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<AlertStatus>('Active', 'Acknowledged', 'Recovered'), {
          maxLength: 12,
        }),
        fc.constantFrom<'ALL' | AlertStatus>('ALL', 'Active', 'Acknowledged', 'Recovered'),
        (statuses, selected) => {
          const alerts: Alert[] = statuses.map((status, index) =>
            makeAlert({ id: `a-${index}`, status }),
          )
          const result = filterByStatus(alerts, selected)
          const expected =
            selected === 'ALL' ? alerts : alerts.filter((alert) => alert.status === selected)
          expect(result.map((alert) => alert.id).sort()).toEqual(
            expected.map((alert) => alert.id).sort(),
          )
        },
      ),
      { numRuns: 100 },
    )
  })
})

describe('AlertsView lifecycle', () => {
  it('muestra el botón Acknowledge solo para alertas activas', () => {
    const acknowledge = vi.fn()
    renderWithContexts(<AlertsView />, {
      alerts: { alerts: [makeAlert()], acknowledge },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }))
    expect(acknowledge).toHaveBeenCalledWith('alert-1')
  })

  it('muestra la marca de confirmación y oculta el botón', () => {
    renderWithContexts(<AlertsView />, {
      alerts: {
        alerts: [
          makeAlert({
            id: 'acknowledged',
            status: 'Acknowledged',
            acknowledgedAt: '2026-01-01T10:00:00.000Z',
          }),
        ],
      },
    })
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument()
    expect(screen.getByText(/Confirmada:/)).toBeInTheDocument()
  })

  it('conserva el historial de una alerta recuperada', () => {
    renderWithContexts(<AlertsView />, {
      alerts: {
        alerts: [
          makeAlert({
            id: 'recovered',
            status: 'Recovered',
            recoveredAt: '2026-01-01T11:00:00.000Z',
          }),
        ],
      },
    })
    expect(screen.getByText(/Recuperada:/)).toBeInTheDocument()
  })
})

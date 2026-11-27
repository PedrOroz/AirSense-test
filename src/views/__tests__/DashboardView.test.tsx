import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { makeAlert, makeReadingHistory } from '../../test/fixtures'
import { renderWithContexts } from '../../test/renderWithContexts'
import { DashboardView } from '../Dashboard/DashboardView'

interface ChartProps {
  data: { datasets: Array<{ data: number[] }> }
}

const { chartProps } = vi.hoisted(() => ({
  chartProps: [] as ChartProps[],
}))

vi.mock('react-chartjs-2', () => ({
  Line: (props: ChartProps) => {
    chartProps.push(props)
    return <div data-testid="line-chart" />
  },
}))

describe('DashboardView', () => {
  beforeEach(() => {
    chartProps.length = 0
  })

  it('muestra métricas independientes, etiqueta experimental y series acotadas', () => {
    const history = makeReadingHistory(25)
    const alerts = Array.from({ length: 12 }, (_, index) =>
      makeAlert({ id: `alert-${index}`, timestamp: new Date(Date.now() - index * 1000).toISOString() }),
    )

    renderWithContexts(<DashboardView />, {
      sensor: { latestReading: history[history.length - 1], readingHistory: history },
      alerts: { alerts },
    })

    expect(screen.getByText('MQ-135 ADC')).toBeInTheDocument()
    expect(screen.getByText(/(Low|Medium|High) \(experimental\)/)).toBeInTheDocument()
    expect(screen.queryByText(/Good|Moderate|Poor/)).not.toBeInTheDocument()
    expect(chartProps[0].data.datasets[0].data).toHaveLength(20)
    expect(
      screen.getByRole('list', { name: 'Alertas recientes' }).querySelectorAll('li'),
    ).toHaveLength(10)
  })
})

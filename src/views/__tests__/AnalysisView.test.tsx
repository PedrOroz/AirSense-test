import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { makeReadingHistory } from '../../test/fixtures'
import { renderWithContexts } from '../../test/renderWithContexts'
import { AnalysisView } from '../Analysis/AnalysisView'

interface ChartProps {
  data: { datasets: unknown[] }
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

describe('AnalysisView', () => {
  beforeEach(() => {
    chartProps.length = 0
  })

  it('muestra estado vacío cuando no hay lecturas', () => {
    renderWithContexts(<AnalysisView />)
    expect(screen.getByText('No hay lecturas disponibles todavía.')).toBeInTheDocument()
  })

  it('muestra estado vacío cuando la ventana no contiene lecturas', () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000
    renderWithContexts(<AnalysisView />, {
      sensor: { readingHistory: makeReadingHistory(3, twoHoursAgo) },
    })
    expect(screen.getByText('No hay lecturas en la ventana seleccionada.')).toBeInTheDocument()
  })

  it('alterna el gráfico superpuesto', () => {
    renderWithContexts(<AnalysisView />, {
      sensor: { readingHistory: makeReadingHistory(5) },
    })
    expect(chartProps).toHaveLength(3)
    chartProps.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Overlay' }))
    expect(chartProps).toHaveLength(4)
    expect(chartProps[3].data.datasets).toHaveLength(3)
  })
})

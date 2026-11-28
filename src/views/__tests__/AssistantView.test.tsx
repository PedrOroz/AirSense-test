import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { ChatProvider } from '../../context/ChatContext'
import { SensorContext } from '../../context/SensorContext'
import type { SensorContextValue } from '../../context/SensorContext'
import { makeReading } from '../../test/fixtures'
import { renderWithContexts } from '../../test/renderWithContexts'
import {
  SensorSidePanel,
  isFreshReading,
} from '../../components/SensorSidePanel/SensorSidePanel'
import { AssistantView } from '../Assistant/AssistantView'

vi.mock('../../services/chatService', () => ({
  chatService: {
    submitMessage: (text: string) =>
      new Promise((resolve) => {
        setTimeout(
          () =>
            resolve({
              ok: true,
              data: {
                id: `assistant-${Date.now()}`,
                author: 'assistant',
                text: `Respuesta a ${text}`,
                timestamp: new Date().toISOString(),
              },
            }),
          400,
        )
      }),
  },
}))

const THRESHOLD = 5 * 60 * 1000

function sensorValue(latestReading = makeReading()): SensorContextValue {
  return {
    latestReading,
    readingHistory: [latestReading],
    connectionStatus: 'SIMULATED',
    isLoading: false,
    error: null,
  }
}

describe('SensorSidePanel staleness', () => {
  it('Property 12: los valores live aparecen solo dentro del umbral', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), (ageMs) => {
        const now = Date.parse('2026-01-01T12:00:00.000Z')
        const reading = makeReading({ timestamp: new Date(now - ageMs).toISOString() })
        expect(isFreshReading(reading, now, THRESHOLD)).toBe(ageMs <= THRESHOLD)
      }),
      { numRuns: 100 },
    )
  })

  it('muestra valores frescos y oculta los antiguos', () => {
    const now = Date.parse('2026-01-01T12:00:00.000Z')
    const fresh = makeReading({ timestamp: new Date(now - 299_000).toISOString() })
    const stale = makeReading({ timestamp: new Date(now - 301_000).toISOString() })

    const { unmount } = renderWithContexts(
      <SensorSidePanel reading={fresh} staleThresholdMs={THRESHOLD} now={now} />,
    )
    expect(screen.getByText('22.5 °C')).toBeInTheDocument()
    unmount()

    renderWithContexts(<SensorSidePanel reading={stale} staleThresholdMs={THRESHOLD} now={now} />)
    expect(screen.getByText(/no disponibles en este momento/)).toBeInTheDocument()
  })
})

describe('AssistantView', () => {
  it('muestra el indicador de escritura y luego la respuesta', async () => {
    vi.useFakeTimers()
    try {
      render(
        <SensorContext.Provider value={sensorValue()}>
          <ChatProvider>
            <AssistantView />
          </ChatProvider>
        </SensorContext.Provider>,
      )

      const input = screen.getByLabelText('Escribe tu pregunta')
      fireEvent.change(input, { target: { value: 'temperatura' } })
      fireEvent.submit(input.closest('form')!)

      await act(async () => {
        vi.advanceTimersByTime(200)
      })
      expect(screen.getByRole('status', { name: 'El asistente está escribiendo' })).toBeInTheDocument()

      await act(async () => {
        vi.advanceTimersByTime(1500)
      })
      expect(
        screen.queryByRole('status', { name: 'El asistente está escribiendo' }),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('article', { name: 'Message from assistant' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

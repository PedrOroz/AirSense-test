import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { AlertContext } from '../context/AlertContext'
import type { AlertContextValue } from '../context/AlertContext'
import { ChatContext } from '../context/ChatContext'
import type { ChatContextValue } from '../context/ChatContext'
import { SensorContext } from '../context/SensorContext'
import type { SensorContextValue } from '../context/SensorContext'

export interface TestContextOverrides {
  sensor?: Partial<SensorContextValue>
  alerts?: Partial<AlertContextValue>
  chat?: Partial<ChatContextValue>
}

export function renderWithContexts(ui: ReactElement, overrides: TestContextOverrides = {}) {
  const sensor: SensorContextValue = {
    latestReading: null,
    readingHistory: [],
    connectionStatus: 'SIMULATED',
    isLoading: false,
    error: null,
    ...overrides.sensor,
  }
  const alerts: AlertContextValue = {
    alerts: [],
    unacknowledgedCount: 0,
    acknowledge: () => undefined,
    error: null,
    ...overrides.alerts,
  }
  const chat: ChatContextValue = {
    messages: [],
    isTyping: false,
    submit: () => undefined,
    error: null,
    ...overrides.chat,
  }

  return render(
    <SensorContext.Provider value={sensor}>
      <AlertContext.Provider value={alerts}>
        <ChatContext.Provider value={chat}>{ui}</ChatContext.Provider>
      </AlertContext.Provider>
    </SensorContext.Provider>,
  )
}

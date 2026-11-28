import { createContext, useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { chatService } from '../services/chatService'
import type { ChatMessage } from '../types/chat'
import type { ServiceError } from '../types/service'

export interface ChatContextValue {
  messages: ChatMessage[]
  isTyping: boolean
  submit: (text: string) => void
  error: ServiceError | null
}

export const ChatContext = createContext<ChatContextValue | null>(null)

export function ChatProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isTyping, setIsTyping] = useState(false)
  const [error, setError] = useState<ServiceError | null>(null)

  const submit = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    }
    const history = messages.map(({ author, text: content }) => ({ role: author, text: content }))
    setMessages((current) => [...current, userMessage])
    setIsTyping(true)

    void chatService
      .submitMessage(trimmed, null, history)
      .then((result) => {
        if (!result.ok) {
          setError(result.error)
          return
        }
        setMessages((current) => [...current, result.data])
        setError(null)
      })
      .catch((cause) => {
        setError({
          code: 'CHAT_REQUEST_ERROR',
          message: 'No se pudo conectar con el asistente.',
          cause,
        })
      })
      .finally(() => {
        setIsTyping(false)
      })
  }, [messages])

  const value = useMemo<ChatContextValue>(
    () => ({ messages, isTyping, submit, error }),
    [messages, isTyping, submit, error],
  )

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

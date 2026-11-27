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
    setMessages((current) => [...current, userMessage])
    setIsTyping(true)

    void chatService.submitMessage(trimmed).then((result) => {
      setIsTyping(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setMessages((current) => [...current, result.data])
      setError(null)
    })
  }, [])

  const value = useMemo<ChatContextValue>(
    () => ({ messages, isTyping, submit, error }),
    [messages, isTyping, submit, error],
  )

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

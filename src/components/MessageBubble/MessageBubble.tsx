import type { ChatMessage } from '../../types/chat'

export interface MessageBubbleProps {
  message: ChatMessage
}

export function MessageBubble({ message }: MessageBubbleProps) {
  return (
    <article
      className={message.author === 'user' ? 'messageUser' : 'messageAssistant'}
      aria-label={`Message from ${message.author}`}
    >
      <strong>{message.author === 'user' ? 'Tú' : 'Asistente'}</strong>
      <p>{message.text}</p>
    </article>
  )
}

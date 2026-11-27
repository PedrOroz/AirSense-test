import { MessageBubble } from '../MessageBubble/MessageBubble'
import { TypingIndicator } from '../TypingIndicator/TypingIndicator'
import type { ChatMessage } from '../../types/chat'

export interface ConversationPanelProps {
  messages: ChatMessage[]
  isTyping: boolean
}

export function ConversationPanel({ messages, isTyping }: ConversationPanelProps) {
  return (
    <section aria-label="Conversación" className="conversationPanel">
      {messages.length === 0 && <p role="status">Haz una pregunta para empezar la conversación.</p>}
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      <TypingIndicator isTyping={isTyping} />
    </section>
  )
}

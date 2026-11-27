import { useState } from 'react'
import type { FormEvent } from 'react'
import { Send } from 'lucide-react'

export interface MessageInputProps {
  onSubmit: (text: string) => void
  disabled?: boolean
}

export function MessageInput({ onSubmit, disabled = false }: MessageInputProps) {
  const [text, setText] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim() || disabled) return
    onSubmit(text)
    setText('')
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="chat-message">Escribe tu pregunta</label>
      <div className="messageInputRow">
        <input
          id="chat-message"
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={disabled}
          autoComplete="off"
        />
        <button type="submit" disabled={disabled || !text.trim()} aria-label="Enviar mensaje">
          <Send size={18} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

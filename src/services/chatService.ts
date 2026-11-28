import { FALLBACK_RESPONSE, RESPONSE_TEMPLATES } from '../constants/chatTemplates'
import { getChatSourceConfig } from '../types/config'
import type { ChatHistoryEntry, ChatMessage, FallbackResponse, ResponseTemplate } from '../types/chat'
import type { SensorReading } from '../types/sensor'
import type { ServiceResult } from '../types/service'

export const CHAT_RESPONSE_DELAY_MS = 1500

/** Deterministic keyword matcher: highest score wins, ties go to the first template. */
export function matchTemplate(
  message: string,
  templates: ResponseTemplate[],
): ResponseTemplate | FallbackResponse {
  const normalized = `${message ?? ''}`.toLowerCase().trim()
  let best: ResponseTemplate | null = null
  let bestScore = 0

  for (const template of templates) {
    const score = template.keywords.filter((keyword) => normalized.includes(keyword)).length
    if (score > bestScore) {
      best = template
      bestScore = score
    }
  }

  return best ?? FALLBACK_RESPONSE
}

export async function submitLocalMessage(
  text: string,
  context?: SensorReading | null,
  history?: ChatHistoryEntry[],
): Promise<ServiceResult<ChatMessage>> {
  void context
  void history
  try {
    const matched = matchTemplate(text, RESPONSE_TEMPLATES)
    await new Promise<void>((resolve) => setTimeout(resolve, CHAT_RESPONSE_DELAY_MS))
    const message: ChatMessage = {
      id: `message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: 'assistant',
      text: matched.responseText,
      timestamp: new Date().toISOString(),
    }
    return { ok: true, data: message }
  } catch (cause) {
    return {
      ok: false,
      error: { code: 'CHAT_MATCH_ERROR', message: 'No se pudo preparar la respuesta', cause },
    }
  }
}

function remoteErrorMessage(status: number): string {
  if (status === 429) return 'El asistente está saturado. Espera un momento y vuelve a intentarlo.'
  if (status >= 500) return 'El asistente no está disponible en este momento.'
  return 'No se pudo obtener una respuesta del asistente.'
}

export function createRemoteChatSubmitter(
  baseUrl: string,
  fetcher: typeof fetch = fetch,
): (text: string, history?: ChatHistoryEntry[]) => Promise<ServiceResult<ChatMessage>> {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat`
  return async (text, history = []) => {
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: history.slice(-10),
        }),
      })
      if (!response.ok) {
        return {
          ok: false,
          error: { code: `HTTP_${response.status}`, message: remoteErrorMessage(response.status) },
        }
      }
      const payload: unknown = await response.json()
      const reply = typeof payload === 'object' && payload !== null ? (payload as { reply?: unknown }).reply : undefined
      if (typeof reply !== 'string' || reply.trim() === '') {
        return {
          ok: false,
          error: { code: 'CHAT_INVALID_RESPONSE', message: 'El asistente devolvió una respuesta inesperada.' },
        }
      }
      return {
        ok: true,
        data: {
          id: `message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          author: 'assistant',
          text: reply.trim(),
          timestamp: new Date().toISOString(),
        },
      }
    } catch (cause) {
      return {
        ok: false,
        error: {
          code: 'CHAT_REQUEST_ERROR',
          message: 'No se pudo conectar con el asistente.',
          cause,
        },
      }
    }
  }
}

const chatConfig = getChatSourceConfig()
const submitRemoteMessage = createRemoteChatSubmitter(chatConfig.apiUrl)

export async function submitMessage(
  text: string,
  context?: SensorReading | null,
  history?: ChatHistoryEntry[],
): Promise<ServiceResult<ChatMessage>> {
  if (chatConfig.type === 'remote') return submitRemoteMessage(text, history)
  return submitLocalMessage(text, context, history)
}

export const chatService = { matchTemplate, submitMessage, submitLocalMessage, createRemoteChatSubmitter }

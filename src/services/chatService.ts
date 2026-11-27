import { FALLBACK_RESPONSE, RESPONSE_TEMPLATES } from '../constants/chatTemplates'
import type { ChatMessage, FallbackResponse, ResponseTemplate } from '../types/chat'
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

/** Demo chat adapter: resolves a predefined answer after a short delay. */
export async function submitMessage(
  text: string,
  context?: SensorReading | null,
): Promise<ServiceResult<ChatMessage>> {
  void context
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
      error: { code: 'CHAT_MATCH_ERROR', message: 'Failed to prepare a response', cause },
    }
  }
}

export const chatService = { matchTemplate, submitMessage }

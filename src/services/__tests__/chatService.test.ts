import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import type { ChatHistoryEntry, FallbackResponse, ResponseTemplate } from '../../types/chat'
import { createRemoteChatSubmitter, matchTemplate } from '../chatService'

function template(id: string, keywords: string[]): ResponseTemplate {
  return { id, keywords, responseText: `response-${id}`, topics: [] }
}

function isFallback(result: ResponseTemplate | FallbackResponse): boolean {
  return !('topics' in result)
}

describe('chatService.matchTemplate', () => {
  it('returns the fallback when no keyword matches', () => {
    expect(matchTemplate('', [template('a', ['aire'])])).toHaveProperty('responseText')
    expect(isFallback(matchTemplate('xyz', [template('a', ['aire'])]))).toBe(true)
  })

  it('Property 9: matching always returns a template or fallback', () => {
    fc.assert(
      fc.property(fc.string(), (message) => {
        const result = matchTemplate(message, [
          template('a', ['aire', 'temperatura']),
          template('b', ['humedad']),
        ])
        expect(result).not.toBeNull()
        expect(result).not.toBeUndefined()
        expect(typeof result.responseText).toBe('string')
      }),
      { numRuns: 100 },
    )
  })

  it('Property 10: the highest-scoring template wins', () => {
    const t1 = template('t1', ['aire', 'calidad'])
    const t2 = template('t2', ['humedad'])
    fc.assert(
      fc.property(fc.string(), (prefix) => {
        const result = matchTemplate(`${prefix} aire calidad humedad`, [t1, t2])
        expect(result).toBe(t1)
      }),
      { numRuns: 100 },
    )
  })

  it('Property 11: ties are resolved by array position and deterministically', () => {
    const t1 = template('t1', ['aire'])
    const t2 = template('t2', ['calidad'])
    expect(matchTemplate('aire calidad', [t1, t2])).toBe(t1)
    expect(matchTemplate('aire calidad', [t2, t1])).toBe(t2)
    expect(matchTemplate('aire calidad', [t1, t2])).toBe(matchTemplate('aire calidad', [t1, t2]))
  })
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function message(index: number): ChatHistoryEntry {
  return {
    role: index % 2 === 0 ? 'user' : 'assistant',
    text: `mensaje-${index}`,
  }
}

describe('chatService.createRemoteChatSubmitter', () => {
  it('posts the message and recent history to /chat and maps the reply', async () => {
    const fetcher = vi.fn(
      async (_input: string | URL | Request, _init?: RequestInit) =>
        jsonResponse({ reply: '  La lectura es 92. ' }),
    )
    const submit = createRemoteChatSubmitter('https://api.example/', fetcher)

    const result = await submit('¿qué marca?', Array.from({ length: 12 }, (_, index) => message(index)))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.author).toBe('assistant')
    expect(result.data.text).toBe('La lectura es 92.')
    expect(fetcher).toHaveBeenCalledOnce()
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://api.example/chat')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
    const body = JSON.parse(String(init?.body))
    expect(body.message).toBe('¿qué marca?')
    expect(body.history).toHaveLength(10)
    expect(body.history[0]).toEqual({ role: 'user', text: 'mensaje-2' })
  })

  it('returns a Spanish error for HTTP failures', async () => {
    const fetcher = vi.fn(async () => jsonResponse({ error: 'internal' }, 503))
    const submit = createRemoteChatSubmitter('https://api.example', fetcher)

    const result = await submit('hola')

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('HTTP_503')
    expect(result.error.message).toContain('no está disponible')
  })

  it('returns a structured error when the network fails', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('offline')
    })
    const submit = createRemoteChatSubmitter('https://api.example', fetcher)

    const result = await submit('hola')

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('CHAT_REQUEST_ERROR')
    expect(result.error.message).toContain('No se pudo conectar')
  })

  it('rejects unexpected payloads without exposing them', async () => {
    const fetcher = vi.fn(async () => jsonResponse({ output: 'raw bedrock json' }))
    const submit = createRemoteChatSubmitter('https://api.example', fetcher)

    const result = await submit('hola')

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('CHAT_INVALID_RESPONSE')
    expect(result.error.message).not.toContain('raw bedrock json')
  })
})

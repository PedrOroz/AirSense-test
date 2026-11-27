import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { FallbackResponse, ResponseTemplate } from '../../types/chat'
import { matchTemplate } from '../chatService'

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

import { describe, expect, it } from 'vitest'
import { formatTimestamp, formatValue } from '../formatters'

describe('formatters', () => {
  it('formats timestamps as HH:mm:ss', () => {
    expect(formatTimestamp('2026-01-01T09:05:07.000Z')).toMatch(/^\d{2}:\d{2}:\d{2}$/)
    expect(formatTimestamp('not-a-date')).toBe('--:--:--')
  })

  it('formats values with the requested precision', () => {
    expect(formatValue(22.5, 1)).toBe('22.5')
    expect(formatValue(300, 0)).toBe('300')
  })
})

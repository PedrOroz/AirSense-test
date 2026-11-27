import type { Trend } from '../types/sensor'

const TREND_WINDOW = 6

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/**
 * Derive a metric's trend by comparing the mean of the last three samples
 * with the mean of the three samples before them.
 *
 * @param history - chronological numeric history for one metric
 * @param threshold - minimum absolute mean difference that counts as a change
 * @returns 'INCREASING', 'STABLE', or 'DECREASING'; 'STABLE' for fewer than 6 samples
 */
export function deriveTrend(history: number[], threshold: number): Trend {
  if (history.length < TREND_WINDOW) return 'STABLE'

  const recent = history.slice(-3)
  const previous = history.slice(-TREND_WINDOW, -3)
  const delta = average(recent) - average(previous)

  if (delta > threshold) return 'INCREASING'
  if (delta < -threshold) return 'DECREASING'
  return 'STABLE'
}

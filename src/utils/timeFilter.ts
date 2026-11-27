import type { TimeWindow } from '../types/config'
import type { SensorReading } from '../types/sensor'

const WINDOW_MS: Record<Exclude<TimeWindow, 'session'>, number> = {
  '10min': 10 * 60 * 1000,
  '30min': 30 * 60 * 1000,
  '1hour': 60 * 60 * 1000,
}

/**
 * Select readings inside a temporal window. `session` returns all readings.
 *
 * @param readings - full in-memory history
 * @param window - selected time window
 */
export function filterReadingsByWindow(
  readings: SensorReading[],
  window: TimeWindow,
): SensorReading[] {
  if (window === 'session') return readings.slice()

  const now = Date.now()
  const cutoff = now - WINDOW_MS[window]
  return readings.filter((reading) => {
    const timestamp = Date.parse(reading.timestamp)
    return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= now
  })
}

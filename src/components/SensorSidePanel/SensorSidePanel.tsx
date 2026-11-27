import type { SensorReading } from '../../types/sensor'

export interface SensorSidePanelProps {
  reading: SensorReading | null
  staleThresholdMs: number
  now?: number
}

/** A reading is live when its age is within the staleness threshold. */
export function isFreshReading(
  reading: SensorReading | null,
  now: number,
  staleThresholdMs: number,
): boolean {
  if (!reading) return false
  const timestamp = Date.parse(reading.timestamp)
  if (!Number.isFinite(timestamp)) return false
  return now - timestamp <= staleThresholdMs
}

export function SensorSidePanel({
  reading,
  staleThresholdMs,
  now = Date.now(),
}: SensorSidePanelProps) {
  const fresh = isFreshReading(reading, now, staleThresholdMs)

  return (
    <div role="group" aria-label="Lecturas actuales" className="sensorSidePanel">
      {fresh && reading ? (
        <dl>
          <dt>Índice analógico MQ-135</dt>
          <dd>{reading.mq135}</dd>
          <dt>Temperatura</dt>
          <dd>{reading.temperature} °C</dd>
          <dt>Humedad</dt>
          <dd>{reading.humidity} %</dd>
        </dl>
      ) : (
        <p role="status">Datos de sensores no disponibles en este momento.</p>
      )}
    </div>
  )
}

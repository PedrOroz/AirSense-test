import { MAX_HISTORY_SIZE, SIMULATION_DEFAULTS } from '../types/config'
import type { SimulationConfig } from '../types/config'
import type { ConnectionStatus, SensorReading, SensorState, Trend } from '../types/sensor'
import type { ServiceResult, Subscription, SubscriptionCallback } from '../types/service'
import { deriveTrend } from '../utils/trendDeriver'

const WARMUP_PERIOD_MS = SIMULATION_DEFAULTS.warmupPeriodMs

type MetricName = 'mq135' | 'temperature' | 'humidity'

const STEPS: Record<MetricName, number> = {
  mq135: 30,
  temperature: 0.5,
  humidity: 1,
}

const TREND_THRESHOLDS: Record<MetricName, number> = {
  mq135: 15,
  temperature: 0.3,
  humidity: 0.5,
}

interface MetricValues {
  mq135: number
  temperature: number
  humidity: number
}

interface ActiveRun {
  callback: SubscriptionCallback<SensorReading>
  values: MetricValues
  metricHistory: Record<MetricName, number[]>
  startedAt: number
  handle: ReturnType<typeof setInterval>
}

export interface SimulationEngine {
  start(config: SimulationConfig, callback: SubscriptionCallback<SensorReading>): Subscription
  getLatest(): SensorReading | null
  getHistory(): SensorReading[]
  interruptActiveSubscriptions(): void
}

/** Fall back to 5000 ms when the requested interval is outside [1000, 10000]. */
export function resolveInterval(intervalMs: number): number {
  const { minIntervalMs, maxIntervalMs, intervalMs: fallback } = SIMULATION_DEFAULTS
  return intervalMs >= minIntervalMs && intervalMs <= maxIntervalMs ? intervalMs : fallback
}

function nextValue(
  current: number,
  step: number,
  min: number,
  max: number,
  decimals: number,
  rng: () => number,
): number {
  const delta = (rng() * 2 - 1) * step
  let next = current + delta
  if (next > max) next = current - Math.abs(delta)
  if (next < min) next = current + Math.abs(delta)
  if (delta === 0 && (current === min || current === max)) {
    next = current === min ? min + step : max - step
  }
  const factor = 10 ** decimals
  return Math.round(next * factor) / factor
}

function pushCapped<T>(items: T[], item: T): void {
  if (items.length >= MAX_HISTORY_SIZE) items.shift()
  items.push(item)
}

/** Create an isolated simulation engine with overridable timer functions. */
export function createSimulationEngine(
  timer: {
    setInterval: typeof setInterval
    clearInterval: typeof clearInterval
    now: () => number
  } = {
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    now: () => Date.now(),
  },
): SimulationEngine {
  const runs = new Set<ActiveRun>()
  let latest: SensorReading | null = null
  const history: SensorReading[] = []

  const initialValues: MetricValues = {
    mq135: (SIMULATION_DEFAULTS.mq135.min + SIMULATION_DEFAULTS.mq135.max) / 2,
    temperature:
      (SIMULATION_DEFAULTS.temperature.min + SIMULATION_DEFAULTS.temperature.max) / 2,
    humidity: (SIMULATION_DEFAULTS.humidity.min + SIMULATION_DEFAULTS.humidity.max) / 2,
  }

  function stateFor(connectionStatus: ConnectionStatus, uptime: number): SensorState {
    if (connectionStatus === 'DISCONNECTED') return 'DISCONNECTED'
    return uptime < WARMUP_PERIOD_MS ? 'WARMING_UP' : 'AVAILABLE'
  }

  function tick(run: ActiveRun, rng: () => number): void {
    try {
      const ranges = SIMULATION_DEFAULTS
      run.values = {
        mq135: nextValue(
          run.values.mq135,
          STEPS.mq135,
          ranges.mq135.min,
          ranges.mq135.max,
          0,
          rng,
        ),
        temperature: nextValue(
          run.values.temperature,
          STEPS.temperature,
          ranges.temperature.min,
          ranges.temperature.max,
          1,
          rng,
        ),
        humidity: nextValue(
          run.values.humidity,
          STEPS.humidity,
          ranges.humidity.min,
          ranges.humidity.max,
          1,
          rng,
        ),
      }

      for (const metric of ['mq135', 'temperature', 'humidity'] as const) {
        pushCapped(run.metricHistory[metric], run.values[metric])
      }

      const trends: Record<MetricName, Trend> = {
        mq135: deriveTrend(run.metricHistory.mq135, TREND_THRESHOLDS.mq135),
        temperature: deriveTrend(run.metricHistory.temperature, TREND_THRESHOLDS.temperature),
        humidity: deriveTrend(run.metricHistory.humidity, TREND_THRESHOLDS.humidity),
      }

      const reading: SensorReading = {
        ...run.values,
        timestamp: new Date().toISOString(),
        connectionStatus: 'SIMULATED',
        sensorState: stateFor('SIMULATED', timer.now() - run.startedAt),
        trends,
      }

      latest = reading
      pushCapped(history, reading)
      run.callback({ ok: true, data: reading })
    } catch (cause) {
      const failure: ServiceResult<SensorReading> = {
        ok: false,
        error: {
          code: 'SUBSCRIPTION_TICK_ERROR',
          message: 'Failed to generate a sensor reading',
          cause,
        },
      }
      run.callback(failure)
    }
  }

  function reportInterruption(run: ActiveRun): void {
    if (!runs.has(run)) return
    runs.delete(run)
    timer.clearInterval(run.handle)
    run.callback({
      ok: false,
      error: {
        code: 'SUBSCRIPTION_INTERRUPTED',
        message: 'The sensor stream stopped unexpectedly',
      },
    })
  }

  return {
    start(config, callback) {
      const rng = config.rng ?? Math.random
      const run: ActiveRun = {
        callback,
        values: { ...initialValues },
        metricHistory: { mq135: [], temperature: [], humidity: [] },
        startedAt: timer.now(),
        handle: timer.setInterval(() => tick(run, rng), resolveInterval(config.intervalMs)),
      }
      runs.add(run)
      return {
        unsubscribe: () => {
          if (!runs.delete(run)) return
          timer.clearInterval(run.handle)
        },
      }
    },
    getLatest: () => latest,
    getHistory: () => history.slice(),
    interruptActiveSubscriptions: () => {
      for (const run of [...runs]) reportInterruption(run)
    },
  }
}

export const simulatedDataModule = createSimulationEngine()

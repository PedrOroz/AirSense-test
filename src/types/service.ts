export interface ServiceError {
  code: string
  message: string
  cause?: unknown
}

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; error: ServiceError }

/**
 * Subscription callback channel for a continuous data stream.
 *
 * Every event arrives as a ServiceResult<T>: a reading on success, or a
 * structured error on failure. Error categories:
 * - `SUBSCRIPTION_INIT_ERROR`: startup failure at subscribe() call time.
 * - `SUBSCRIPTION_TICK_ERROR`: per-tick failure; the stream may recover.
 * - `SUBSCRIPTION_INTERRUPTED`: fatal; the interval stopped, no future ticks.
 *
 * Consumer-side errors thrown inside the callback are NOT caught here; they
 * propagate to the caller's own error boundary.
 */
export type SubscriptionCallback<T> = (result: ServiceResult<T>) => void

export interface Subscription {
  unsubscribe: () => void
}

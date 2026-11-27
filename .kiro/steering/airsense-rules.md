# AirSense — Agent Rules

These rules apply to every future agent session on this project. They override any conflicting wording in the requirements or design documents.

## MQ-135 framing

- Always describe the MQ-135 value as an **ADC analog index** in the range **0–1023**.
- Never use `CO₂`, `ppm`, or `AQI` in UI labels, test assertions, code comments, or documentation.

## Experimental labels

- `AnalogIndexLabel` output must always include the word **experimental**.
- Accepted values: `Low (experimental)`, `Medium (experimental)`, `High (experimental)`.
- Rejected values: `Good`, `Moderate`, `Poor`, and any official AQI category.

## No global air quality indicator

- Do not derive or display any composite index across sensors.
- Show MQ-135 ADC, temperature, and humidity independently.

## ServiceResult discipline

- Service Layer functions must return `ServiceResult<T>`.
- No `throw` may escape the service boundary.
- Every `catch` block must return `{ ok: false, error: ServiceError }`.

## Subscription contract

- `SUBSCRIPTION_INIT_ERROR` — failure at startup / subscribe time.
- `SUBSCRIPTION_TICK_ERROR` — per-tick, recoverable failure.
- `SUBSCRIPTION_INTERRUPTED` — fatal; no further ticks will be delivered.
- Consumer-side errors thrown inside the callback are **not** caught by the subscription.

## Simulation-only imports

- `src/simulation/simulatedDataModule.ts` may only be imported from `src/services/sensorService.ts`.
- Views and contexts import from `src/services/` only.

## Injectable RNG

- `SimulationConfig.rng?: () => number` must be respected everywhere random values are produced.
- All simulation tests inject a deterministic RNG instead of relying on `Math.random`.

## Chart registration

- Chart.js elements are registered once in `src/main.tsx`.
- No component may call `ChartJS.register()`.

## CSS tokens

- All colors must reference CSS custom properties from `src/styles/tokens.css`.
- No hex literals in component files or component stylesheets.

## Trend derivation

- `deriveTrend` must return `'STABLE'` when history length is less than 6.
- It never throws and never returns `null`.

## Alert boundary

- A reading exactly equal to `thresholds.critical` is classified as `Warning`, not `Critical`.

## Alert deduplication

- `AlertContext` deduplicates by `Alert.id` before appending, guarding against React StrictMode double-invocation.

## Unacknowledged count

- `unacknowledgedCount = alerts.filter(a => a.status === 'Active').length`.
- Acknowledged and Recovered alerts are excluded.

## Subscription cleanup

- Every `useEffect` that calls `sensorService.subscribe()` must return a cleanup function calling `subscription.unsubscribe()`.

## History cap

- Evict the oldest entry **before** pushing the new one when `readingHistory.length >= MAX_HISTORY_SIZE`.

## Clock interval

- `AppHeader` updates the displayed time every minute (`setInterval(fn, 60_000)`), not every second.

## Accessibility testing

- Use `jest-axe` for WCAG 2.1 AA smoke tests.
- Do not use `@axe-core/react` (browser DevTools only).

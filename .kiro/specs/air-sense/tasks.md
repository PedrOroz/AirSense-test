# Implementation Plan: AirSense

## Overview

Build AirSense as a React + TypeScript + Vite SPA following a strict three-layer architecture (UI → Service Layer → Simulation Module). Tasks proceed foundation-first: steering rules, shared types and constants, simulation engine and service layer, React contexts, reusable components, views, integration wiring. Property-based tests (fast-check) are co-located with the code they validate, immediately after each implementation task.

**Language & Stack:** TypeScript · React 18 · Vite · react-chartjs-2 · React Router v6 · CSS Modules · Lucide Icons · Vitest + jsdom · fast-check · jest-axe

---

## Tasks

- [x] 0. Create Steering Rules file
  - Create `.kiro/steering/airsense-rules.md` with the following guidance for all future agent sessions:
    - **MQ-135 framing:** Always use "ADC analog index" (0–1023). Never use "CO₂", "ppm", or "AQI" in labels, test assertions, or comments.
    - **Experimental labels:** `AnalogIndexLabel` output must include the word "experimental". Accepted values: "Low (experimental)", "Medium (experimental)", "High (experimental)". Reject "Good", "Moderate", "Poor".
    - **No global air quality indicator:** Do not derive or display any composite index across sensors. Each metric is shown independently.
    - **ServiceResult discipline:** Service Layer functions must return `ServiceResult<T>`. No `throw` calls that escape the service boundary. All catch blocks must return `{ ok: false, error: ServiceError }`.
    - **Subscription contract:** Three error codes distinguish failure categories: `SUBSCRIPTION_INIT_ERROR` (startup), `SUBSCRIPTION_TICK_ERROR` (per-tick, recoverable), `SUBSCRIPTION_INTERRUPTED` (fatal). Consumer-side errors inside the callback are not caught by the subscription.
    - **Simulation-only imports:** `src/simulation/simulatedDataModule.ts` must only be imported from `src/services/sensorService.ts`. All view and context files import from `src/services/` only.
    - **Injectable RNG:** `SimulationConfig.rng?: () => number` must be respected. All simulation tests inject a deterministic RNG instead of relying on `Math.random`.
    - **Chart registration:** Chart.js elements are registered once in `src/main.tsx`. No component should call `ChartJS.register()`.
    - **CSS tokens:** All colors must reference CSS custom properties from `src/styles/tokens.css`. No hex literals in component files.
    - **Trend derivation:** `deriveTrend` must return `'STABLE'` when history length < 6 (not throw, not return null).
    - **Alert boundary:** A reading exactly equal to `thresholds.critical` is classified as `Warning`, not `Critical`.
    - **Alert deduplication:** `AlertContext` deduplicates by `Alert.id` before appending. This guards against React StrictMode double-invocation.
    - **Unacknowledged count:** `unacknowledgedCount` = `alerts.filter(a => a.status === 'Active').length`. Acknowledged and Recovered are excluded.
    - **Subscription cleanup:** Every `useEffect` that calls `sensorService.subscribe()` must return a cleanup function that calls `subscription.unsubscribe()`.
    - **History cap:** Evict the oldest entry *before* pushing the new one when `readingHistory.length >= MAX_HISTORY_SIZE`.
    - **Clock interval:** `AppHeader` updates the displayed time every minute, not every second.
    - **Accessibility testing:** Use `jest-axe` for WCAG 2.1 AA smoke tests. Do not use `@axe-core/react` (browser DevTools only).
  - _Requirements: 9.2, 9.4, 9.5, 9.6_

- [x] 1. Bootstrap project and configure tooling
  - Scaffold a Vite + React + TypeScript project (`npm create vite@latest airsense -- --template react-ts`).
  - Install runtime dependencies: `react-router-dom`, `react-chartjs-2`, `chart.js`, `lucide-react`.
  - Install dev dependencies: `vitest`, `@vitest/ui`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `fast-check`, `jest-axe`, `@types/jest-axe`.
  - Configure `vitest.config.ts` with `globals: true`, `environment: 'jsdom'`, and `setupFiles` pointing to a test-setup file that imports `@testing-library/jest-dom` and the `jest-axe` matchers.
  - Create global CSS files: `src/styles/tokens.css` (Theme_Palette custom properties), `src/styles/typography.css` (heading/body/label roles), `src/styles/global.css` (reset + AppShell grid).
  - _Requirements: 10.1, 10.2, 10.5_

- [x] 2. Define all shared TypeScript types and constants
  - [x] 2.1 Create `src/types/sensor.ts`
    - Export `ConnectionStatus`, `SensorState`, `Trend`, and `SensorReading` exactly as specified in the design.
    - _Requirements: 1.1, 1.3, 1.4; Design §Data Models_
  - [x] 2.2 Create `src/types/alert.ts`
    - Export `Severity`, `SensorType`, `AlertStatus`, `AlertThresholds`, `ThresholdConfig`, `Alert`, `SensorAlertState`, and `AlertSystemState`.
    - _Requirements: 4.1, 4.2, 4.3, 4.9; Design §Data Models_
  - [x] 2.3 Create `src/types/chat.ts`
    - Export `MessageAuthor`, `ChatMessage`, `ResponseTemplate`, `ChatTopic`, `FallbackResponse`, and `ChatServiceAdapter`.
    - _Requirements: 5.1, 5.3, 5.4, 5.5; Design §Data Models_
  - [x] 2.4 Create `src/types/service.ts`
    - Export `ServiceResult<T>`, `ServiceError`, `Subscription`, and `SubscriptionCallback<T>`.
    - Include the JSDoc comment describing the three error categories (`SUBSCRIPTION_INIT_ERROR`, `SUBSCRIPTION_TICK_ERROR`, `SUBSCRIPTION_INTERRUPTED`) and the note that consumer-side errors inside the callback are not caught.
    - _Requirements: 9.1, 9.4; Design §Service Layer Contracts_
  - [x] 2.5 Create `src/types/config.ts`
    - Export `SimulationConfig` (including optional `rng?: () => number`), `SIMULATION_DEFAULTS`, `DEFAULT_THRESHOLDS`, `EXPERIMENTAL_ADC_THRESHOLDS`, `MAX_HISTORY_SIZE`, `DASHBOARD_CHART_SIZE`, `HistoryQuery`, `TimeWindow`, `RouteConfig`, and `ExperimentalThresholds`.
    - _Requirements: 1.2, 2.4; Design §Data Models_

- [x] 3. Implement pure utility functions
  - [x] 3.1 Create `src/utils/analogIndexLabel.ts`
    - Implement `deriveAnalogIndexLabel(value: number, thresholds: ExperimentalThresholds): 'Low' | 'Medium' | 'High'`.
    - The function returns the tier string; the component appends "(experimental)" at the display layer.
    - _Requirements: 2.1, 2.8; Design §Reusable Component Inventory_
  - [x]* 3.2 Write property test for `deriveAnalogIndexLabel` (Property 19)
    - **Property 19: Analog index label derivation is deterministic and total**
    - For any integer `v ∈ [0, 1023]` and any valid `ExperimentalThresholds` where `low.max < medium.max`, the function returns exactly `'Low'`, `'Medium'`, or `'High'` and returns the same value on repeated calls.
    - Verify that the output is never `'Good'`, `'Moderate'`, `'Poor'`, or `'AQI'`.
    - **Validates: Requirements 2.1**
  - [x] 3.3 Create `src/utils/trendDeriver.ts`
    - Implement `deriveTrend(history: number[], threshold: number): Trend`.
    - Logic: compare `avg(last3)` vs `avg(prev3)` using the per-metric thresholds (`mq135=15`, `temperature=0.3`, `humidity=0.5`).
    - Return `'STABLE'` when history length < 6 (insufficient data — never throw, never return null).
    - _Requirements: 1.1; Design §Simulation Engine Logic_
  - [x]* 3.4 Write property test for `deriveTrend` (Property 21)
    - **Property 21: Trend derivation is total and deterministic**
    - For any numeric array of length ≥ 1 and any positive threshold, the function returns exactly one of `'INCREASING'`, `'STABLE'`, or `'DECREASING'` and returns the same value for the same input.
    - Verify `'STABLE'` is returned when array length < 6.
    - **Validates: Requirements 1.1**
  - [x] 3.5 Create `src/utils/alertClassifier.ts`
    - Implement `classifyReading(value, thresholds, previousState)` exactly as specified in the design's classification algorithm (strict `>` comparisons, boundary-is-Warning rule).
    - _Requirements: 4.1, 4.2, 4.3, 4.9; Design §Alert Classification Algorithm_
  - [x]* 3.6 Write property test for `classifyReading` (Property 6)
    - **Property 6: Alert severity classification is correct and complete**
    - Test domains: `v ∈ [0, 1023]` for MQ-135 ADC; `v ∈ [15.0, 40.0]` for temperature; `v ∈ [0.0, 100.0]` for humidity. Use valid threshold pairs `{warning: w, critical: c}` where `w < c` and both are within the sensor's physical range.
    - Verify all four outcome branches including the `v === c` boundary case (must yield Warning, not Critical).
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [x]* 3.7 Write property test for one-alert-per-crossing (Property 7)
    - **Property 7: One alert per threshold-crossing event**
    - For any sequence of N ≥ 2 readings all strictly above the same threshold, `classifyReading` called in sequence emits exactly one alert (on the first crossing); subsequent calls return `shouldEmitAlert = false`.
    - **Validates: Requirements 4.9**
  - [x] 3.8 Create `src/utils/timeFilter.ts`
    - Implement `filterReadingsByWindow(readings: SensorReading[], window: TimeWindow): SensorReading[]`.
    - Map each `TimeWindow` to a millisecond offset from `Date.now()` and return readings whose `timestamp` falls within that window.
    - _Requirements: 3.2, 3.3, 3.6; Design §Data Models_
  - [x]* 3.9 Write property test for `filterReadingsByWindow` (Property 20)
    - **Property 20: Temporal filter is a subset predicate**
    - For any reading history and any `TimeWindow`, every result reading is within the window boundary, and no out-of-window reading appears in the result.
    - **Validates: Requirements 3.3, 3.6**
  - [x] 3.10 Create `src/utils/formatters.ts`
    - Implement `formatTimestamp(iso: string): string` (returns `HH:mm:ss`).
    - Implement `formatValue(value: number, decimals: number): string`.
    - _Requirements: 2.1, 2.2_

- [x] 4. Checkpoint — Verify utilities
  - Run `npx vitest --run`. All utility unit tests and property tests must pass. Ask the user if anything is unclear before proceeding.

- [x] 5. Implement the Simulation Module
  - [x] 5.1 Create `src/simulation/simulatedDataModule.ts`
    - Accept optional `rng?: () => number` in `SimulationConfig` (default: `Math.random`). Use `rng` for all random number generation to enable deterministic tests.
    - Implement the boundary-reversal random walk for `mq135` (step=30, range=[100,900]), `temperature` (step=0.5, range=[15,40]), and `humidity` (step=1.0, range=[20,95]).
    - Implement interval clamping: if `intervalMs ∉ [1000, 10000]`, use 5000.
    - Implement `SensorState` derivation from `ConnectionStatus` + 30 s warmup (`WARMUP_PERIOD_MS`). `ConnectionStatus` is always `'SIMULATED'`.
    - Implement trend computation by calling `deriveTrend` from `src/utils/trendDeriver.ts` after each tick.
    - Expose `start(config: SimulationConfig, callback: SubscriptionCallback<SensorReading>): Subscription`.
    - On tick error, call callback with `{ ok: false, error: { code: 'SUBSCRIPTION_TICK_ERROR', ... } }`. On unexpected interval stop, call once with `{ ok: false, error: { code: 'SUBSCRIPTION_INTERRUPTED', ... } }`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6; Design §Simulation Engine Logic_
  - [x]* 5.2 Write property tests for simulation schema and bounds (Properties 1–4)
    - Use an injected RNG (e.g., a seeded PRNG) for all tests — do not rely on `Math.random`.
    - **Property 1:** Schema validation — `mq135` integer in [100,900], temperature ≤1 decimal, humidity ≤1 decimal, valid ISO 8601 timestamp, all enums valid.
    - **Property 2:** Interval clamping — effective interval equals input when in [1000,10000], else 5000.
    - **Property 3:** Temperature in [15.0,40.0] and humidity in [20.0,95.0] for all readings.
    - **Property 4:** `mq135` in [100,900] for all readings.
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4**
  - [x]* 5.3 Write deterministic boundary reversal tests (Property 5)
    - **Property 5: Boundary reversal invariants**
    - Inject an RNG that drives `mq135` to its upper boundary (900). Assert that the next tick value is strictly less than 900.
    - Inject an RNG that drives `mq135` to its lower boundary (100). Assert that the next tick value is strictly greater than 100.
    - Assert no metric returns the same boundary value on two consecutive ticks when driven to that boundary.
    - **Validates: Requirements 1.4**

- [x] 6. Implement the Service Layer
  - [x] 6.1 Create `src/services/sensorService.ts`
    - Implement `subscribe(callback: SubscriptionCallback<SensorReading>): Subscription`.
      - Wraps `simulatedDataModule.start()` in a try/catch.
      - If `start()` throws, call callback once with `{ ok: false, error: { code: 'SUBSCRIPTION_INIT_ERROR', ... } }` and return a no-op `Subscription`.
      - On tick errors from the module, forward the `{ ok: false }` result through the callback unchanged.
    - Implement `getLatest(): ServiceResult<SensorReading>`.
    - Implement `getHistory(query?: HistoryQuery): ServiceResult<SensorReading[]>`.
    - _Requirements: 9.1, 9.2, 9.3, 9.4; Design §Service Layer Contract_
  - [x]* 6.2 Write property test for Service Layer error handling (Property 17)
    - **Property 17: Service Layer error handling — no unhandled exceptions**
    - For any error thrown by the underlying data source, `getLatest()` returns `{ ok: false, error: ServiceError }` and does not throw.
    - **Validates: Requirements 9.4**
  - [x]* 6.3 Write property test for subscription error surfacing (Property 18)
    - **Property 18: Subscription errors are surfaced, not silently dropped**
    - Simulate three scenarios: (a) `start()` throws → callback receives `SUBSCRIPTION_INIT_ERROR`; (b) a tick throws → callback receives `SUBSCRIPTION_TICK_ERROR`; (c) interval clears unexpectedly → callback receives `SUBSCRIPTION_INTERRUPTED`.
    - Verify that in all cases the callback is called and no error is silently swallowed.
    - **Validates: Requirements 9.4**
  - [x] 6.4 Create `src/services/alertService.ts`
    - Maintain `AlertSystemState` internally (mq135, temperature, humidity each start as `'Normal'`).
    - Implement `evaluateReading(reading: SensorReading): ServiceResult<Alert[]>`.
    - Implement `acknowledge(id: string): ServiceResult<void>` — sets `status → 'Acknowledged'` and `acknowledgedAt`.
    - Implement `markRecovered(sensorType: SensorType): ServiceResult<void>` — finds the most recent Active/Acknowledged alert for that sensor, sets `status → 'Recovered'` and `recoveredAt`. Preserves full alert history.
    - _Requirements: 4.1, 4.2, 4.3, 4.8, 4.9; Design §Alert Classification Algorithm_
  - [x]* 6.5 Write property test for alert lifecycle transitions (Property 8)
    - **Property 8: Alert lifecycle transitions are valid**
    - For any alert in any state, only the transitions `Active→Acknowledged`, `Active→Recovered`, `Acknowledged→Recovered` are possible. Status never regresses. Recovered alerts retain their full history.
    - **Validates: Requirements 4.9**
  - [x] 6.6 Create `src/constants/chatTemplates.ts`
    - Define at least 5 `ResponseTemplate` objects covering topics: air-quality, temperature, humidity, sensor-status, and ventilation.
    - Each template has `id`, `keywords: string[]` (lowercase), `responseText`, and `topics`.
    - Include one `FallbackResponse`.
    - No credentials or external URLs.
    - _Requirements: 5.3, 5.4, 5.5, 9.5_
  - [x] 6.7 Create `src/services/chatService.ts`
    - Implement `matchTemplate(message: string, templates: ResponseTemplate[]): ResponseTemplate | FallbackResponse`.
      - Normalize, score per template (keyword substring count), return highest-scoring or fallback.
      - Tie-break: return the template that appears first in the array (stable, deterministic).
    - Implement `submitMessage(text: string, context?: SensorReading | null): Promise<ServiceResult<ChatMessage>>` conforming to `ChatServiceAdapter`.
    - Simulate a 1–3 s delay before returning the matched response.
    - _Requirements: 5.2, 5.3, 5.4, 5.5; Design §Keyword Matching Algorithm_
  - [x]* 6.8 Write property test for keyword matching totality (Property 9)
    - **Property 9: Keyword matching always returns a template or fallback**
    - For any arbitrary string (including empty, Unicode, strings with no matching keywords), `matchTemplate` returns a `ResponseTemplate` or `FallbackResponse` and never throws, returns null, or returns undefined.
    - **Validates: Requirements 5.4, 5.5**
  - [x]* 6.9 Write property tests for keyword match scoring and tie-breaking (Properties 10 and 11)
    - **Property 10: Keyword match selects the highest-scoring template**
    - Construct two templates `T1` and `T2` with known keyword sets. Build a message that scores higher on `T1`. Assert `matchTemplate` returns `T1`.
    - **Property 11: Keyword match tie-break is by array position**
    - Construct two templates `T1` and `T2` that score equally for a given message. Place `T1` before `T2` in the array. Assert `matchTemplate` returns `T1`. Swap positions and assert `matchTemplate` returns `T2`.
    - Verify determinism: calling `matchTemplate` twice with the same inputs returns the same result.
    - **Validates: Requirements 5.4**

- [x] 7. Checkpoint — Verify service layer
  - Run `npx vitest --run`. All service layer tests must pass. Ask the user if anything is unclear before proceeding.

- [x] 8. Implement React Contexts and custom hooks
  - [x] 8.1 Create `src/context/SensorContext.tsx`
    - Provider subscribes to `sensorService.subscribe()` on mount and calls `unsubscribe()` on unmount.
    - On `{ ok: true, data }`: append to `readingHistory`. Evict oldest entry first when `readingHistory.length >= MAX_HISTORY_SIZE` (cap at 1000 — evict before push).
    - On `{ ok: false, error }`: update `error` state; do not append to history.
    - Deduplicates readings by `timestamp` to guard against React StrictMode double-invocation.
    - Exposes `latestReading`, `readingHistory`, `connectionStatus`, `isLoading`, `error`.
    - _Requirements: 1.5, 9.2; Design §SensorContext_
  - [x]* 8.2 Write property test for dashboard history slice (Property 13)
    - **Property 13: Dashboard history is bounded to 20 readings**
    - For any history of length N, `readingHistory.slice(-DASHBOARD_CHART_SIZE)` contains `min(N, 20)` entries, the most recent 20.
    - **Validates: Requirements 2.4**
  - [x]* 8.3 Write property test for in-memory history cap (Property 14)
    - **Property 14: In-memory history cap enforced at 1000**
    - After the history reaches 1000, adding one reading results in exactly 1000 entries with the previously oldest entry gone.
    - **Validates: Requirements 1.2**
  - [x] 8.4 Create `src/context/AlertContext.tsx`
    - Provider watches `SensorContext.latestReading`; on each new reading calls `alertService.evaluateReading()`.
    - Deduplicates new alerts by `id` before prepending to `alerts[]`.
    - On a recovery (`Info`) event: updates the matching Active/Acknowledged alert's `status → 'Recovered'` and sets `recoveredAt`. Preserves full alert history.
    - Exposes `alerts`, `unacknowledgedCount` (= `alerts.filter(a => a.status === 'Active').length`), `acknowledge(id)`, `error`.
    - _Requirements: 4.8, 4.9; Design §AlertContext_
  - [x] 8.5 Create `src/context/ChatContext.tsx`
    - `submit(text)` appends user message immediately, sets `isTyping = true` within 200 ms, then after 1–3 s appends the assistant response and sets `isTyping = false`.
    - _Requirements: 5.1, 5.2, 5.9; Design §ChatContext_
  - [x] 8.6 Create custom hooks `src/hooks/useSensor.ts`, `src/hooks/useAlerts.ts`, `src/hooks/useChat.ts`
    - Each hook wraps its context with a null-guard that throws a helpful error if used outside the provider.
    - _Requirements: 9.2; Design §Custom Hooks_

- [x] 9. Implement shared/layout components
  - [x] 9.1 Create `src/components/AppHeader/AppHeader.tsx` + `.module.css`
    - Renders `ConnectionStatusBadge` and current date/time. Clock updates every **minute** (not every second) via `setInterval(fn, 60_000)`.
    - On mobile, renders a hamburger button with `aria-expanded` and `aria-controls="sidebar"`.
    - _Requirements: 2.3, 8.1; Design §AppHeader_
  - [x] 9.2 Create `src/components/ConnectionStatusBadge/ConnectionStatusBadge.tsx`
    - Renders badge for `'CONNECTED' | 'SIMULATED' | 'DISCONNECTED'` using theme color tokens.
    - _Requirements: 2.3; Design §Reusable Component Inventory_
  - [x] 9.3 Create `src/components/SimulatedBanner/SimulatedBanner.tsx`
    - Non-dismissible top banner; renders only when `connectionStatus === 'SIMULATED'`.
    - _Requirements: 1.6; Design §AppShell_
  - [x] 9.4 Create `src/components/Sidebar/Sidebar.tsx` + `Sidebar.module.css`
    - Desktop: persistent, collapsible. Collapsed shows icons only; expanded shows icons + labels.
    - Toggle button: `aria-expanded`, `aria-controls="sidebar"`.
    - Mobile (<768px): hidden by default, opens as overlay drawer with `aria-modal="true"` and focus trap.
    - _Requirements: 8.1, 8.4, 8.5; Design §Layout Structure_
  - [x] 9.5 Create `src/components/SidebarNavLink/SidebarNavLink.tsx`
    - Uses React Router `NavLink`; applies active CSS class + `aria-current="page"` automatically.
    - _Requirements: 8.1; Design §Routing Design_
  - [x] 9.6 Create `src/App.tsx` and `src/main.tsx`
    - `main.tsx`: register Chart.js elements once; wrap app in `React.StrictMode` and `BrowserRouter`.
    - `App.tsx`: define `routes[]`, wrap providers (`SensorProvider → AlertProvider → ChatProvider`), render `AppShell` with `<Outlet />`. Add `NotFoundView` on `'*'`.
    - _Requirements: 8.2, 8.3; Design §Routing Design_

- [x] 10. Implement metric and status display components
  - [x] 10.1 Create `src/components/MetricCard/MetricCard.tsx` + `.module.css`
    - Applies severity color via CSS module class (not inline style).
    - Renders `TrendIndicator` when `trend` prop is provided.
    - _Requirements: 2.1, 2.2, 10.1, 10.3; Design §MetricCard_
  - [x] 10.2 Create `src/components/SensorStateBadge/SensorStateBadge.tsx`
    - Renders distinct icon + text for each `SensorState` value.
    - Accepts `aria-label` prop.
    - _Requirements: 2.3; Design §SensorStateBadge_
  - [x] 10.3 Create `src/components/TrendIndicator/TrendIndicator.tsx`
    - Renders a Lucide arrow icon + visible text label for each `Trend` value (not icon alone).
    - `aria-label` is derived from `metricName` prop + trend direction.
    - _Requirements: 10.1; Design §TrendIndicator_
  - [x] 10.4 Create `src/components/AnalogIndexLabel/AnalogIndexLabel.tsx`
    - Calls `deriveAnalogIndexLabel`; renders result with "(experimental)" suffix.
    - Must never render "Good", "Moderate", "Poor", or "AQI".
    - _Requirements: 2.1, 2.8; Design §AnalogIndexLabel_
  - [x] 10.5 Create `src/components/EmptyState/EmptyState.tsx`
    - Centered placeholder with optional `LucideIcon` and a `message` string.
    - _Requirements: 3.5, 3.6, 4.7; Design §EmptyState_

- [x] 11. Implement chart components
  - [x] 11.1 Create `src/components/SensorChart/SensorChart.tsx` + `.module.css`
    - Thin wrapper around `react-chartjs-2` `<Line>`. Never imports `chart.js` or `react-chartjs-2` in view components.
    - Container uses `role="img"` + `aria-label`.
    - Options: `responsive: true`, `maintainAspectRatio: false`, `animation: false`, x-axis labels as `HH:mm:ss`.
    - _Requirements: 2.4, 10.1; Design §Chart.js Integration_
  - [x] 11.2 Create `src/components/OverlayChart/OverlayChart.tsx`
    - Multi-dataset `<Line>` chart; each dataset has unique `borderColor` + unique `borderDash` pattern.
    - `aria-label` describes all overlaid metrics.
    - _Requirements: 3.4; Design §Overlay Mode_

- [x] 12. Implement alert components
  - [x] 12.1 Create `src/components/AlertCard/AlertCard.tsx` + `.module.css`
    - Renders severity via: (1) color-coded left border, (2) distinct Lucide icon, (3) visible text label — never color alone.
    - Shows `acknowledgedAt` or `recoveredAt` when present.
    - Renders "Acknowledge" button only when `status === 'Active'` and `onAcknowledge` prop is provided.
    - _Requirements: 4.1, 4.5, 10.1, 10.3; Design §AlertCard_
  - [x] 12.2 Create `src/components/AlertList/AlertList.tsx`
    - Renders an ordered list of `AlertCard` components, respecting `maxItems` prop.
    - _Requirements: 2.5; Design §AlertList_
  - [x] 12.3 Create `src/components/SeverityFilterBar/SeverityFilterBar.tsx`
    - Filter pills for `'Info' | 'Warning' | 'Critical' | 'ALL'`.
    - `role="group"` + `aria-label="Filter by severity"`.
    - _Requirements: 4.6; Design §SeverityFilterBar_
  - [x] 12.4 Create `src/components/AlertStatusFilterBar/AlertStatusFilterBar.tsx`
    - Filter pills for `'Active' | 'Acknowledged' | 'Recovered' | 'ALL'`.
    - `role="group"` + `aria-label="Filter by status"`.
    - _Requirements: 4.5; Design §AlertStatusFilterBar_

- [x] 13. Implement chat components
  - [x] 13.1 Create `src/components/MessageBubble/MessageBubble.tsx`
    - Visually distinguishes `user` vs `assistant`; each bubble has `aria-label` encoding the author.
    - _Requirements: 5.1; Design §MessageBubble_
  - [x] 13.2 Create `src/components/TypingIndicator/TypingIndicator.tsx`
    - Animated three-dot indicator; visible only while `isTyping === true`.
    - _Requirements: 5.2; Design §TypingIndicator_
  - [x] 13.3 Create `src/components/MessageInput/MessageInput.tsx`
    - Explicit `<label>` linked via `htmlFor`. Disables submit while `disabled` prop is true.
    - _Requirements: 5.1; Design §MessageInput_
  - [x] 13.4 Create `src/components/SensorSidePanel/SensorSidePanel.tsx`
    - Displays live values when `(now - reading.timestamp) ≤ staleThresholdMs`.
    - Displays placeholder message when stale or `reading` is null.
    - _Requirements: 5.6, 5.7; Design §SensorSidePanel_
  - [x] 13.5 Create `src/components/DemoBanner/DemoBanner.tsx`
    - Persistent label: "Demo — not connected to AI".
    - _Requirements: 5.8; Design §DemoBanner_

- [x] 14. Implement filter and content components
  - [x] 14.1 Create `src/components/TimeFilterBar/TimeFilterBar.tsx`
    - Filter pills for `'10min' | '30min' | '1hour' | 'session'`.
    - `role="group"` + `aria-label="Filter by time window"`.
    - _Requirements: 3.2; Design §TimeFilterBar_
  - [x] 14.2 Create `src/components/KnowledgeSection/KnowledgeSection.tsx`
    - Renders `title`, `body` (ReactNode), `LucideIcon`, and optional `references: Reference[]`.
    - Unique `id` for anchor linking.
    - _Requirements: 6.1–6.7; Design §KnowledgeSection_
  - [x] 14.3 Create `src/components/TableOfContents/TableOfContents.tsx`
    - Renders anchor links to each section `id`. Any section reachable within ≤2 interactions.
    - _Requirements: 6.5; Design §TableOfContents_

- [x] 15. Checkpoint — Verify components
  - Run `npx vitest --run`. All component unit tests must pass. Ask the user if anything is unclear before proceeding.

- [x] 16. Implement Dashboard View
  - [x] 16.1 Create `src/views/Dashboard/DashboardView.tsx` + `.module.css`
    - Consumes `useSensor()` and `useAlerts()`.
    - Renders three `MetricCard` components (mq135, temperature, humidity) with `severity` and `trend`.
    - Renders `AnalogIndexLabel` with `EXPERIMENTAL_ADC_THRESHOLDS`.
    - Renders `SensorStateBadge` for `latestReading.sensorState`.
    - Renders `TrendIndicator` per metric.
    - Renders `SensorChart` with `readingHistory.slice(-DASHBOARD_CHART_SIZE)` (20 readings max).
    - Renders `AlertList` with the 10 most recent alerts (`maxItems={10}`).
    - Does NOT derive or display any composite environmental quality score.
    - _Requirements: 2.1–2.8; Design §DashboardView_
  - [x]* 16.2 Write unit tests for DashboardView
    - Verify "MQ-135 ADC" label appears (not "CO₂" or "AQI").
    - Verify "(experimental)" appears in the analog index label.
    - Verify no composite quality label (e.g., "Good", "Moderate", "Poor") is rendered.
    - Verify chart dataset length is `min(historyLength, 20)`.
    - Verify alert list shows ≤10 items.
    - _Requirements: 2.4, 2.8_

- [x] 17. Implement Analysis View
  - [x] 17.1 Create `src/views/Analysis/AnalysisView.tsx` + `.module.css`
    - Consumes `useSensor()`.
    - Renders `TimeFilterBar`; applies `filterReadingsByWindow` to `readingHistory`.
    - Renders three separate `SensorChart` components (one per metric).
    - Renders `OverlayChart` for overlay mode (toggled by an "Overlay" button).
    - Shows `EmptyState` when history is empty.
    - Shows `EmptyState` with no-results-in-window message when filter yields zero results but history is non-empty.
    - _Requirements: 3.1–3.6; Design §AnalysisView_
  - [x]* 17.2 Write unit tests for AnalysisView
    - Empty history → no-data empty state message.
    - Non-empty history, filter yields zero → no-results-in-window message.
    - _Requirements: 3.5, 3.6_

- [x] 18. Implement Alerts View
  - [x] 18.1 Create `src/views/Alerts/AlertsView.tsx`
    - Consumes `useAlerts()`.
    - Renders `SeverityFilterBar` and `AlertStatusFilterBar`; applies both filters to `alerts[]`.
    - Renders filtered alerts in reverse chronological order using `AlertCard` with `onAcknowledge`.
    - Shows `EmptyState` when no alerts in session.
    - _Requirements: 4.4, 4.5, 4.6, 4.7; Design §AlertsView_
  - [x]* 18.2 Write property tests for alert filters (Properties 15 and 16)
    - **Property 15: Alert severity filter is complete and exclusive** — filtered result contains only alerts with `severity === s`, and all such alerts are present.
    - **Property 16: Alert status filter is complete and exclusive** — filtered result contains only alerts with `status === s`, and all such alerts are present.
    - **Validates: Requirements 4.5, 4.6**
  - [x]* 18.3 Write unit tests for alert lifecycle in AlertsView
    - Active alert: "Acknowledge" button is visible.
    - Acknowledged alert: no button; `acknowledgedAt` is shown.
    - Recovered alert: `recoveredAt` is shown; full history preserved.
    - _Requirements: 4.9_

- [x] 19. Implement Assistant View
  - [x] 19.1 Create `src/views/Assistant/AssistantView.tsx`
    - Consumes `useChat()` and `useSensor()`.
    - Renders `DemoBanner` (persistent, always visible).
    - Renders `SensorSidePanel` with `staleThresholdMs = 5 * 60 * 1000`.
    - Renders `ConversationPanel` with `MessageBubble` list and `TypingIndicator`.
    - Renders `MessageInput`; on submit calls `ChatContext.submit()`.
    - _Requirements: 5.1–5.9; Design §AssistantView_
  - [x]* 19.2 Write property test for staleness check (Property 12)
    - **Property 12: Sensor data staleness check is correct**
    - For any reading with timestamp `t` and current time `now`, `SensorSidePanel` renders live values when `(now-t) ≤ 300000ms` and placeholder when `(now-t) > 300000ms`.
    - **Validates: Requirements 5.6, 5.7**
  - [x]* 19.3 Write integration test for chatbot response timing
    - Submitting a message → `TypingIndicator` appears within 200 ms (fake timers); assistant response appears after 1–3 s.
    - _Requirements: 5.2_

- [x] 20. Implement Knowledge Center and About Views
  - [x] 20.1 Create `src/views/KnowledgeCenter/KnowledgeCenterView.tsx`
    - Renders `TableOfContents` and four `KnowledgeSection` components:
      1. MQ-135 sensor — operating principles, analog output nature, limitations (non-selective, temperature/humidity sensitivity, lack of calibration). Why raw ADC is used instead of ppm.
      2. DHT11 sensor — measured quantities (temperature, humidity), accuracy (±2 °C / ±5 % RH), operating conditions, and unavailable-reading semantics.
      3. Indoor air quality concepts — indoor pollutants, CO₂ accumulation, VOCs, ventilation importance, health effects. Cites established references (e.g., WHO guidelines, ASHRAE 62.1).
      4. Classroom ventilation — recommended air change rates, indicators of poor ventilation, corrective actions.
    - Each section includes a `references: Reference[]` array with at least one bibliographic entry (author, title, year, optional URL).
    - Each section body uses plain text (≤100 words per paragraph) for future RAG ingestion.
    - _Requirements: 6.1–6.7; Design §KnowledgeCenterView_
  - [x] 20.2 Create `src/views/About/AboutView.tsx`
    - Three sections: Project (AirSense, classroom target, ODS 3, ODS 11), Hardware (Arduino UNO R3, MQ-135, DHT11, LCD, LED indicators, buzzer), Future Stages (≥3 named stages).
    - Persistent source notice visible without interaction: simulated by default, real readings when the WebSocket backend is configured.
    - _Requirements: 7.1–7.4; Design §AboutView_
  - [x] 20.3 Create `src/views/NotFound/NotFoundView.tsx`
    - Shows route-not-found message and link to `/`.
    - _Requirements: 8.3; Design §Routing Design_

- [x] 21. Implement AppShell and wire all routes
  - [x] 21.1 Create `src/components/AppShell/AppShell.tsx` + `.module.css`
    - Composes `AppHeader`, `SimulatedBanner`, `Sidebar`, and `<Outlet />`.
    - Sidebar state (collapsed/expanded, mobile drawer open) lives in local state inside `AppShell`.
    - Layout grid: responsive from 320px to 1920px.
    - _Requirements: 8.1, 8.4, 8.5, 8.6; Design §AppShell_
  - [x] 21.2 Wire all six routes in `src/App.tsx`
    - Confirm each route path matches the design spec.
    - Confirm `NotFoundView` on `'*'`.
    - _Requirements: 8.1, 8.2, 8.3_

- [x] 22. Checkpoint — Full integration check
  - Run `npx vitest --run` to confirm all tests pass.
  - Manually verify: sidebar collapses/expands; `SimulatedBanner` visible on all views; Dashboard auto-updates; alert acknowledge changes status; chatbot shows `TypingIndicator` and response within expected timing.
  - Ask the user if anything needs adjustment before the final tasks.

- [x] 23. Accessibility integration
  - [x] 23.1 Create `src/views/__tests__/AccessibilitySmoke.test.tsx`
    - Install `jest-axe` and `@types/jest-axe` (already in devDependencies from task 1).
    - In the test setup file, extend `expect` with `toHaveNoViolations` from `jest-axe`.
    - Write one smoke test per view (Dashboard, Analysis, Alerts, Assistant, KnowledgeCenter, About) that renders the view in a minimal provider context and asserts `expect(await axe(container)).toHaveNoViolations()`.
    - _Requirements: 10.4, 10.6_
   - [x]* 23.2 Write unit tests for severity accessibility (never color alone)
     - For `AlertCard` with each `Severity`, assert that both a Lucide icon element and a visible text label are rendered alongside the color indicator.
     - _Requirements: 10.1, 10.3; Design §Color and Severity Communication_

- [x] 24. Local Arduino backend and configurable data source
  - [x] 24.1 Implement `backend/` FastAPI + PySerial reader with `/api/health`, `/api/sensors/latest`, `/api/sensors/status`, and `/ws/sensors`.
    - Single serial owner in `SerialReader`; newline-delimited JSON; raw `mq135_adc` 0–1023; DHT11 `null` for invalid reads; no fabricated readings.
    - Tests in `backend/tests/` with a fake serial class; `26 passed`.
  - [x] 24.2 Add `DataSourceType` and `getSensorSourceConfig()` in `src/types/config.ts`, with `VITE_SENSOR_SOURCE` (`simulated` | `websocket`) and `VITE_WS_URL`.
  - [x] 24.3 Add `SensorDataSource` and `websocketSensorSource.ts`; refactor `sensorService.ts` to delegate to a configurable source while keeping simulated as default and the `ServiceResult<T>` contract unchanged.
  - [x] 24.4 Wire `SensorContext` to the configured source; mark `CONNECTED` only from real readings; guard `alertService` against unavailable DHT11 values.
  - [x]* 24.5 Add adapter/service/alert regression tests; frontend suite at `71 passed`, `npm run typecheck` and `npm run lint` clean.

---


## Notes

- Tasks marked with `*` are property-based or unit tests. They are strongly recommended and required for correctness validation; they may be deferred for a faster MVP but must pass before any production release.
- Task 0 (Steering) must be completed first — it sets the rules all subsequent tasks follow.
- All 21 correctness properties from design.md are covered by tasks in this plan (Properties 1–21).
- Property numbering in tasks matches property numbering in design.md exactly.
- Checkpoints after each major phase catch integration issues early.
- The clock in `AppHeader` updates every minute; sensor charts update on every reading tick.

---

## Task Dependency Graph

```json
{
  "waves": [
    {
      "id": 0,
      "label": "Steering — must run first",
      "tasks": ["0"]
    },
    {
      "id": 1,
      "label": "Bootstrap",
      "tasks": ["1"]
    },
    {
      "id": 2,
      "label": "Shared types (all independent)",
      "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5"]
    },
    {
      "id": 3,
      "label": "Pure utilities implementations (depend on types)",
      "tasks": ["3.1", "3.3", "3.5", "3.8", "3.10"]
    },
    {
      "id": 4,
      "label": "Utility property tests (depend on their implementations)",
      "tasks": ["3.2", "3.4", "3.6", "3.7", "3.9"]
    },
    {
      "id": 5,
      "label": "Checkpoint 1 + Simulation module",
      "tasks": ["4", "5.1"]
    },
    {
      "id": 6,
      "label": "Simulation property tests + Service layer implementations",
      "tasks": ["5.2", "5.3", "6.1", "6.4", "6.6", "6.7"]
    },
    {
      "id": 7,
      "label": "Service layer property tests (depend on 6.1, 6.4, 6.7)",
      "tasks": ["6.2", "6.3", "6.5", "6.8", "6.9"]
    },
    {
      "id": 8,
      "label": "Checkpoint 2 + React Contexts",
      "tasks": ["7", "8.1", "8.4", "8.5", "8.6"]
    },
    {
      "id": 9,
      "label": "Context property tests (depend on 8.1, 8.4)",
      "tasks": ["8.2", "8.3"]
    },
    {
      "id": 10,
      "label": "Layout + metric + status components (depend on types and hooks)",
      "tasks": ["9.1", "9.2", "9.3", "9.4", "9.5", "9.6", "10.1", "10.2", "10.3", "10.4", "10.5"]
    },
    {
      "id": 11,
      "label": "Chart, alert, chat, filter components (depend on wave 10)",
      "tasks": ["11.1", "11.2", "12.1", "12.2", "12.3", "12.4", "13.1", "13.2", "13.3", "13.4", "13.5", "14.1", "14.2", "14.3"]
    },
    {
      "id": 12,
      "label": "Checkpoint 3 + Views (depend on all components)",
      "tasks": ["15", "16.1", "17.1", "18.1", "19.1", "20.1", "20.2", "20.3"]
    },
    {
      "id": 13,
      "label": "View tests (depend on their views)",
      "tasks": ["16.2", "17.2", "18.2", "18.3", "19.2", "19.3"]
    },
    {
      "id": 14,
      "label": "AppShell + routing (depend on all views and components)",
      "tasks": ["21.1", "21.2"]
    },
    {
      "id": 15,
      "label": "Checkpoint 4 + Accessibility",
      "tasks": ["22", "23.1", "23.2"]
    },
    {
      "id": 16,
      "label": "Local backend + configurable source (depend on service layer)",
      "tasks": ["24.1", "24.2", "24.3", "24.4", "24.5"]
    }
  ]
}
```

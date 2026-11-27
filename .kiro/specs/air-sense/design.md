# Design Document: AirSense

## Overview

AirSense is a React + TypeScript single-page application (SPA) that monitors classroom environmental conditions — MQ-135 analog sensor readings, temperature, and humidity — and presents them through six distinct views. The data source is selected once in `src/types/config.ts` from `VITE_SENSOR_SOURCE`: `simulated` (default) or `websocket`. In websocket mode a local FastAPI backend owns the Arduino serial port and pushes readings to the SPA; views and contexts never change because the Service Layer contract (`ServiceResult<T>`) is identical in both modes.

The platform targets teachers, school administrators, and students who need an at-a-glance understanding of indoor environmental conditions without requiring deep technical knowledge.

> **Important:** The MQ-135 sensor produces a raw ADC value (0–1023). AirSense does **not** claim to measure CO₂ concentration precisely, nor does it compute or display an official Air Quality Index (AQI). All threshold values are configurable experimental parameters used for demonstration purposes only. Temperature and humidity thresholds are similarly experimental and are not presented as universal health or safety limits.

**Goals for this design:**
- Define every TypeScript interface and type so implementation can begin without ambiguity
- Specify the alert classification algorithm precisely enough to generate property-based tests
- Describe the keyword-matching algorithm for the demo chatbot
- Document the simulation engine rules
- Identify all reusable UI components and their props signatures
- Establish clear error handling contracts for the Service Layer

---

## Architecture

### Layer Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│  Browser                                                            │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  React SPA (Vite + TypeScript)                              │   │
│  │                                                             │   │
│  │  ┌───────────────────────────────────────────────────────┐  │   │
│  │  │  UI Layer  (Views + Reusable Components)              │  │   │
│  │  │  Dashboard │ Analysis │ Alerts │ Assistant │ KC │ About│  │   │
│  │  └────────────────────────┬──────────────────────────────┘  │   │
│  │                           │ only calls                       │   │
│  │  ┌────────────────────────▼──────────────────────────────┐  │   │
│  │  │  Service Layer  (src/services/)                       │  │   │
│  │  │  SensorService │ AlertService │ ChatService           │  │   │
│  │  └────────────────────────┬──────────────────────────────┘  │   │
│  │                           │ implements                       │   │
│  │  ┌────────────────────────▼──────────────────────────────┐  │   │
│  │  │  Data Sources (src/services/)                         │  │   │
│  │  │  SimulatedSource │ WebSocketSensorSource             │  │   │
│  │  └────────────────────────┬──────────────────────────────┘  │   │
│  │                           │ websocket mode only             │   │
│  │  ┌────────────────────────▼──────────────────────────────┐  │   │
│  │  │  Local Backend (backend/, Python)                     │  │   │
│  │  │  FastAPI + PySerial → Arduino UNO R3                  │  │   │
│  │  └───────────────────────────────────────────────────────┘  │   │
│  │                                                             │   │
│  │  ┌───────────────────────────────────────────────────────┐  │   │
│  │  │  State (React Context + hooks)                        │  │   │
│  │  │  SensorContext │ AlertContext │ ChatContext            │  │   │
│  │  └───────────────────────────────────────────────────────┘  │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

### Data Flow

```
SimulatedDataModule
  │  produces SensorReading every N seconds
  ▼
SensorService.subscribe(callback: SubscriptionCallback<SensorReading>)
  │  delivers ServiceResult<SensorReading> to subscribers on each tick
  │  delivers { ok: false, error } on any error — never drops silently
  ▼
SensorContext (React Context)
  │  holds readingHistory[], latestReading, connectionStatus (global, separate from readings)
  ├──▶ Dashboard View  (reads latest + history slice of 20)
  ├──▶ Analysis View   (reads full history + filtered slice)
  └──▶ Assistant View  (reads latest for panel display)

AlertService.evaluateReading(reading)
  │  computes Alert[] from new reading
  ▼
AlertContext
  │  holds alerts[] (with acknowledgement state)
  ├──▶ Dashboard View  (last 10 alerts)
  └──▶ Alerts View     (full history + filtered view + acknowledge action)

ChatService.submitMessage(text)
  │  returns ChatResponse via keyword matching (demo) or future RAG backend
  ▼
ChatContext
  │  holds conversationHistory[]
  └──▶ Assistant View
```

In websocket mode the first step of the flow is replaced by:

```
Arduino UNO R3 (COM12, 115200 baud)
  │  newline-delimited JSON (mq135_adc, temperature_c, humidity_pct, device_id)
  ▼
SerialReader (backend/app/serial_reader.py) — single serial owner, one daemon thread
  │  validates ADC 0–1023; DHT11 invalid reads become null; trend/sensorState computed
  ▼
ReadingHub (backend/app/main.py) — fan-out to connected WebSocket clients
  │  also exposed through GET /api/sensors/latest and GET /api/sensors/status
  ▼
WebSocketSensorSource (src/services/websocketSensorSource.ts)
  │  parses into ServiceResult<SensorReading>; keeps last valid DHT11 value on null
  ▼
SensorService → same SensorContext and UI flow as simulated mode
```

Connection status is data, not transport state: `SIMULATED` is the initial value in simulated mode, `DISCONNECTED` is the initial value in websocket mode, and `CONNECTED` is only set from a reading whose `connectionStatus` is `CONNECTED` (Arduino available). A socket `open` event never marks the sensor as connected.

### Component Tree

```
App
├── AppShell
│   ├── SimulatedBanner          (always visible in simulated mode)
│   ├── AppHeader                (device status badge + current date/time)
│   ├── Sidebar                  (persistent, collapsible on desktop; drawer on mobile)
│   │   └── SidebarNavLink × 6
│   └── <Outlet />               (React Router)
│
├── DashboardView
│   ├── MetricCard × 3           (MQ-135 ADC index, temp, humidity)
│   ├── AnalogIndexLabel         (experimental thresholds — not an official AQI)
│   ├── SensorStateBadge         (WARMING_UP | AVAILABLE | DISCONNECTED)
│   ├── TrendIndicator           (INCREASING | STABLE | DECREASING per metric)
│   ├── SensorChart              (react-chartjs-2, last 20 readings)
│   ├── AlertList                (last 10 alerts)
│   └── SummaryPanel
│
├── AnalysisView
│   ├── TimeFilterBar
│   ├── SensorChart × 3          (individual charts)
│   ├── OverlayChart             (optional overlay mode)
│   └── EmptyState
│
├── AlertsView
│   ├── SeverityFilterBar
│   ├── AlertStatusFilterBar     (Active | Acknowledged | Recovered | All)
│   ├── AlertCard × N            (with acknowledge action)
│   └── EmptyState
│
├── AssistantView
│   ├── SensorSidePanel          (live values or placeholder)
│   ├── DemoBanner               (persistent demo notice — no AI connected)
│   ├── ConversationPanel
│   │   ├── MessageBubble × N
│   │   └── TypingIndicator
│   └── MessageInput
│
├── KnowledgeCenterView
│   ├── TableOfContents
│   └── KnowledgeSection × 4
│
├── AboutView
│   ├── ProjectSection
│   ├── HardwareSection
│   └── FutureStagesSection
│
└── NotFoundView
```

---

## Components and Interfaces

### Reusable Component Inventory

| Component | Props | Responsibility |
|---|---|---|
| `MetricCard` | `label, value, unit, severity?, trend?` | Displays one sensor metric with optional severity color and trend arrow |
| `AnalogIndexLabel` | `reading: number, thresholds: ExperimentalThresholds` | Derives and renders Low / Medium / High experimental label for MQ-135 ADC index — not an official AQI |
| `SensorStateBadge` | `state: SensorState` | Badge showing WARMING_UP / AVAILABLE / DISCONNECTED |
| `TrendIndicator` | `trend: Trend, metricName: string` | Arrow icon + text label showing INCREASING / STABLE / DECREASING for a metric |
| `ConnectionStatusBadge` | `status: ConnectionStatus` | Badge showing CONNECTED / SIMULATED / DISCONNECTED (global device connection) |
| `SimulatedBanner` | — | Non-dismissible top banner, renders only when status = SIMULATED |
| `AppHeader` | `connectionStatus, sensorState` | Top bar with device status badge and current date/time display (updated every minute) |
| `Sidebar` | `routes: RouteConfig[], isCollapsed, onToggle` | Persistent collapsible sidebar on desktop; drawer on mobile |
| `SidebarNavLink` | `to, label, icon, isActive` | Single sidebar nav item using React Router `NavLink` |
| `SensorChart` | `datasets: ChartDataset[], labels: string[], title: string, ariaLabel: string` | react-chartjs-2 Line chart wrapper |
| `OverlayChart` | `datasets: ChartDataset[], labels: string[], title: string, ariaLabel: string` | Multi-dataset react-chartjs-2 chart for overlay mode |
| `AlertCard` | `alert: Alert, onAcknowledge?: (id: string) => void` | Single alert row with severity color + icon + text label; acknowledge action |
| `AlertList` | `alerts: Alert[], maxItems?: number` | Renders an ordered list of AlertCards |
| `SeverityFilterBar` | `selected: Severity \| 'ALL', onChange` | Filter pill group for severity selection |
| `AlertStatusFilterBar` | `selected: AlertStatus \| 'ALL', onChange` | Filter pill group: Active / Acknowledged / Recovered / All |
| `TimeFilterBar` | `selected: TimeWindow, onChange` | Filter pill group for time window selection |
| `EmptyState` | `message: string, icon?: LucideIcon` | Centered placeholder for empty data states |
| `MessageBubble` | `message: ChatMessage` | Single message row, distinguishes user vs assistant visually and via aria-label |
| `TypingIndicator` | — | Animated dots while assistant is processing |
| `MessageInput` | `onSubmit: (text: string) => void, disabled?: boolean` | Text input + submit button with accessible label |
| `SensorSidePanel` | `reading: SensorReading \| null, staleThresholdMs: number` | Shows live values or placeholder when stale |
| `DemoBanner` | — | Persistent "Demo — not connected to AI" label in the Assistant view |
| `KnowledgeSection` | `id: string, title: string, body: ReactNode, icon: LucideIcon, references?: Reference[]` | Self-contained knowledge article with optional bibliographic references |
| `TableOfContents` | `sections: { id: string, title: string }[]` | Navigable TOC with anchor links |

### Key Component Signatures (TypeScript)

```typescript
// MetricCard
interface MetricCardProps {
  label: string;
  value: number | string;
  unit: string;
  severity?: Severity;
  trend?: Trend;
  'data-testid'?: string;
}

// SensorChart (react-chartjs-2 wrapper)
interface ChartDataset {
  label: string;
  data: number[];
  borderColor: string;
  backgroundColor: string;
  borderDash?: number[];
}
interface SensorChartProps {
  datasets: ChartDataset[];
  labels: string[];          // ISO timestamps or display strings
  title: string;
  ariaLabel: string;         // accessible description for screen readers
  height?: number;
}

// AlertCard
interface AlertCardProps {
  alert: Alert;
  onAcknowledge?: (id: string) => void;
  'data-testid'?: string;
}

// AnalogIndexLabel (experimental — not official AQI)
interface ExperimentalThresholds {
  low: { max: number };      // ADC ≤ low.max → "Low (experimental)"
  medium: { max: number };   // ADC ≤ medium.max → "Medium (experimental)"
  // ADC above medium.max → "High (experimental)"
}
interface AnalogIndexLabelProps {
  reading: number;
  thresholds: ExperimentalThresholds;
}

// SensorStateBadge
interface SensorStateBadgeProps {
  state: SensorState;
  'aria-label'?: string;
}

// TrendIndicator
interface TrendIndicatorProps {
  trend: Trend;
  metricName: string;        // e.g. "MQ-135 ADC" — used in aria-label
}

// Sidebar
interface SidebarProps {
  routes: RouteConfig[];
  isCollapsed: boolean;
  onToggle: () => void;
}

// KnowledgeSection with bibliographic references
interface Reference {
  author: string;
  title: string;
  year: number;
  url?: string;
}
interface KnowledgeSectionProps {
  id: string;
  title: string;
  body: ReactNode;
  icon: LucideIcon;
  references?: Reference[];
}
```

---

## Data Models

### Core TypeScript Interfaces

```typescript
// ─── Sensor Reading ───────────────────────────────────────────────
// ConnectionStatus: global device-level connection state (separate from sensor state)
export type ConnectionStatus = 'CONNECTED' | 'SIMULATED' | 'DISCONNECTED';

// SensorState: operational state of the MQ-135 sensor itself
export type SensorState = 'WARMING_UP' | 'AVAILABLE' | 'DISCONNECTED';

// Trend: direction of change for a metric over the last N readings
export type Trend = 'INCREASING' | 'STABLE' | 'DECREASING';

export interface SensorReading {
  // mq135: raw ADC integer value (0–1023).
  // This is an analog index, NOT a CO₂ concentration or official AQI.
  mq135: number;
  temperature: number;       // float, 1 decimal, °C
  humidity: number;          // float, 1 decimal, %
  timestamp: string;         // ISO 8601
  connectionStatus: ConnectionStatus;
  sensorState: SensorState;
  trends: {
    mq135: Trend;
    temperature: Trend;
    humidity: Trend;
  };
}

// ─── Alerts ───────────────────────────────────────────────────────
export type Severity = 'Info' | 'Warning' | 'Critical';
export type SensorType = 'MQ135' | 'Temperature' | 'Humidity';

// AlertStatus tracks lifecycle: Active → Acknowledged or Recovered
// Valid transitions: Active→Acknowledged, Active→Recovered, Acknowledged→Recovered
// Status never regresses (e.g., Recovered→Active is invalid)
export type AlertStatus = 'Active' | 'Acknowledged' | 'Recovered';

export interface AlertThresholds {
  // All thresholds are experimental/configurable demo values.
  // They do not represent official safety or health limits.
  warning: number;
  critical: number;
}

export interface ThresholdConfig {
  mq135: AlertThresholds;        // ADC analog index thresholds (experimental)
  temperature: AlertThresholds;  // °C thresholds (experimental, not health limits)
  humidity: AlertThresholds;     // % RH thresholds (experimental, not health limits)
}

export interface Alert {
  id: string;                // uuid
  severity: Severity;
  status: AlertStatus;
  sensorType: SensorType;
  measuredValue: number;
  warningThreshold: number;
  criticalThreshold: number;
  timestamp: string;         // ISO 8601 — when alert was generated
  acknowledgedAt?: string;   // ISO 8601 — set when user acknowledges
  recoveredAt?: string;      // ISO 8601 — set when sensor returns to normal
  recommendation: string;    // ≤ 100 chars
}

// ─── Alert Classifier State ────────────────────────────────────────
// Tracks last known state per sensor to implement the
// "one alert per threshold-crossing event" rule (Req 4.9)
export type SensorAlertState = 'Normal' | 'Warning' | 'Critical';

export interface AlertSystemState {
  mq135: SensorAlertState;
  temperature: SensorAlertState;
  humidity: SensorAlertState;
}

// ─── Chat ─────────────────────────────────────────────────────────
export type MessageAuthor = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  author: MessageAuthor;
  text: string;
  timestamp: string;
}

export interface ResponseTemplate {
  id: string;
  keywords: string[];        // lowercase, matched against message
  responseText: string;
  topics: ChatTopic[];
}

export type ChatTopic = 'air-quality' | 'temperature' | 'humidity' | 'sensor-status';

export interface FallbackResponse {
  responseText: string;
}

// ChatServiceAdapter: contract for both demo (keyword matching) and
// future RAG backend. The UI never references the adapter implementation.
// No model credentials or API keys are stored in the frontend.
export interface ChatServiceAdapter {
  submitMessage(text: string, context?: SensorReading | null): Promise<ServiceResult<ChatMessage>>;
}

// ─── Simulation Config ────────────────────────────────────────────
export interface SimulationConfig {
  intervalMs: number;        // effective interval after clamping
  rng?: () => number;        // optional injectable RNG for deterministic tests (default: Math.random)
}

export const SIMULATION_DEFAULTS = {
  intervalMs: 5000,
  minIntervalMs: 1000,
  maxIntervalMs: 10000,
  temperature: { min: 15, max: 40 },
  humidity: { min: 20, max: 95 },
  mq135: { min: 100, max: 900 },
} as const;

// ─── Service Layer Contracts ───────────────────────────────────────
export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ServiceError };

export interface ServiceError {
  code: string;
  message: string;
  cause?: unknown;
}

// ─── Subscription Contract ────────────────────────────────────────
// SubscriptionCallback<T> receives every event as a ServiceResult<T>.
// This unifies reading delivery and error reporting in one typed channel:
//   - { ok: true,  data: T }         → new reading delivered successfully
//   - { ok: false, error: ServiceError } → error during this tick (data missing)
//
// Error categories surfaced through the callback:
//   SUBSCRIPTION_INIT_ERROR    — failure at subscribe() call time (e.g., bad config)
//   SUBSCRIPTION_TICK_ERROR    — error during a specific reading tick (recoverable)
//   SUBSCRIPTION_INTERRUPTED   — the interval was cleared unexpectedly; no future ticks
//
// Consumer errors (thrown inside the callback by the caller) are NOT caught here;
// they propagate to the caller's own error boundary.
//
// unsubscribe() MUST be called on component unmount to prevent memory leaks.
export interface Subscription {
  unsubscribe: () => void;
}
export type SubscriptionCallback<T> = (result: ServiceResult<T>) => void;

// ─── History ──────────────────────────────────────────────────────
// In-memory history is capped at MAX_HISTORY_SIZE readings.
// Oldest readings are evicted when the cap is exceeded.
// getHistory() supports an optional cursor for future pagination
// against a persistent backend (e.g., DynamoDB).
export const MAX_HISTORY_SIZE = 1000;
export const DASHBOARD_CHART_SIZE = 20;

export interface HistoryQuery {
  limit?: number;
  before?: string;   // ISO 8601 cursor — for future backend pagination
  window?: TimeWindow;
}

// ─── Time Filter ──────────────────────────────────────────────────
export type TimeWindow = '10min' | '30min' | '1hour' | 'session';

// ─── Route Config ─────────────────────────────────────────────────
export interface RouteConfig {
  path: string;
  label: string;
  icon: LucideIcon;
}
```

### Default Threshold Configuration

```typescript
// All values below are EXPERIMENTAL DEMO PARAMETERS.
// MQ-135 thresholds apply to raw ADC readings (0–1023), not to any
// official air quality standard. Temperature and humidity thresholds
// are illustrative and do not represent universal health or safety limits.
export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  mq135:       { warning: 500, critical: 750 },  // ADC analog index (experimental)
  temperature: { warning: 30,  critical: 36  },  // °C (experimental)
  humidity:    { warning: 70,  critical: 85  },  // % RH (experimental)
};

// Experimental ADC index labels for the AnalogIndexLabel component.
// Labels "Low / Medium / High" describe relative sensor output only,
// not official air quality categories.
export const EXPERIMENTAL_ADC_THRESHOLDS: ExperimentalThresholds = {
  low:    { max: 300 },   // ADC ≤ 300 → "Low (experimental)"
  medium: { max: 600 },   // ADC ≤ 600 → "Medium (experimental)"
  // ADC > 600 → "High (experimental)"
};
```

### Simulation Engine Logic

The `SimulatedDataModule` uses a **random walk with boundary reversal** to produce realistic-looking, continuous readings. When a step would take a value outside `[min, max]`, the direction is reversed (not clamped), which eliminates the boundary-clustering artifact that a plain `clamp()` would introduce.

The module accepts an optional `rng: () => number` parameter (defaulting to `Math.random`) in `SimulationConfig`. Injecting a seeded PRNG makes the simulation fully deterministic for property-based and unit tests.

```
// Boundary reversal random walk:
direction_t+1 =
  if (state_t + δ > max) → reverse: δ_t+1 = −|δ_t|
  if (state_t + δ < min) → reverse: δ_t+1 = +|δ_t|
  else                   → keep:    δ_t+1 = δ_t

state_t+1 = state_t + δ_t+1

where δ ~ Uniform(−step, +step) redrawn each tick via rng():
  mq135:       step = 30, min = 100, max = 900
  temperature: step = 0.5, min = 15.0, max = 40.0
  humidity:    step = 1.0, min = 20.0, max = 95.0
```

Initial values are drawn from the midpoint of each range on startup. The timestamp is `new Date().toISOString()`. The effective interval is computed as:

```
effectiveInterval = intervalMs ∈ [1000, 10000]
                     ? intervalMs
                     : 5000   // fallback
```

**Trend computation:** After each new reading, the trend for each metric is derived from the last 6 readings in history (last 3 vs. previous 3):

```
trend(metric) =
  if avg(last3) − avg(prev3) > threshold → INCREASING
  if avg(last3) − avg(prev3) < −threshold → DECREASING
  else → STABLE

Returns 'STABLE' when history length < 6 (insufficient data).
Thresholds: mq135 = 15, temperature = 0.3, humidity = 0.5
```

**Sensor state:** `SensorState` is derived from `ConnectionStatus` and warming-up period:

```
SensorState =
  if connectionStatus === 'DISCONNECTED' → 'DISCONNECTED'
  if uptime < WARMUP_PERIOD_MS (30s)     → 'WARMING_UP'
  else                                   → 'AVAILABLE'
```

**History cap:** `readingHistory` is capped at `MAX_HISTORY_SIZE = 1000` readings. When a new reading would exceed this cap, the oldest entry is evicted before the new one is appended (sliding window). The dashboard chart always uses the last `DASHBOARD_CHART_SIZE = 20` entries from the history.

### Alert Classification Algorithm

The alert classifier is a pure function called once per new reading per sensor:

```
function classifyReading(
  value: number,
  thresholds: AlertThresholds,
  previousState: SensorAlertState
): { newState: SensorAlertState; shouldEmitAlert: boolean; severity: Severity | null }

Rules (evaluated in order):
  1. If value > thresholds.critical:
       newState = 'Critical'
       shouldEmitAlert = (previousState !== 'Critical')
       severity = 'Critical'

  2. Else if value > thresholds.warning:
       newState = 'Warning'
       shouldEmitAlert = (previousState !== 'Warning')
       severity = 'Warning'

  3. Else if previousState ∈ {'Warning', 'Critical'}:
       newState = 'Normal'
       shouldEmitAlert = true
       severity = 'Info'   // recovery event

  4. Else:
       newState = 'Normal'
       shouldEmitAlert = false
       severity = null
```

**Boundary rule (Req 4.3):** Conditions use strict inequality (`>`), so a reading exactly equal to `thresholds.critical` satisfies condition 2 (Warning), not condition 1 (Critical). This implements the boundary-is-Warning rule without special casing.

**React StrictMode double-invoke:** `AlertContext` guards against duplicate alerts produced by React StrictMode's double-invocation of effects. It deduplicates by `Alert.id` before appending to the `alerts` array.

### Alert Lifecycle

Each `Alert` moves through a defined lifecycle:

```
Active ──(user acknowledges)──▶ Acknowledged
Active ──(sensor recovers)────▶ Recovered
Acknowledged ──(sensor recovers)──▶ Recovered
```

- **Active:** alert was emitted; sensor remains above Warning threshold.
- **Acknowledged:** user has seen and acknowledged the alert via UI action.
- **Recovered:** an `Info`-severity event has been emitted for this sensor, confirming return to normal. The original Active/Acknowledged alert is updated to `Recovered` and `recoveredAt` is set. The alert history is preserved.

The `AlertContext` exposes an `acknowledge(id: string)` action. All three states are filterable in the `AlertStatusFilterBar`.

**Unacknowledged count:** `unacknowledgedCount` is derived as `alerts.filter(a => a.status === 'Active').length`. Acknowledged and Recovered alerts are excluded.

**Severity communication:** Severity is conveyed through both color (Theme_Palette tokens) and a text label + icon, so the distinction is not lost in monochrome or for users with color vision deficiencies.

### Keyword Matching Algorithm

The chatbot keyword matcher is a pure function:

```
function matchTemplate(
  message: string,
  templates: ResponseTemplate[]
): ResponseTemplate | FallbackResponse

Steps:
  1. Normalize: message.toLowerCase().trim()
  2. For each template, count how many of its keywords appear
     as substrings in the normalized message.
     score(template) = keywords.filter(kw => message.includes(kw)).length
  3. Keep only templates with score > 0.
  4. If no templates match → return fallback response.
  5. Else → return template with highest score.
     Tie-break: return the template that appears FIRST in the
     templates array (stable, deterministic — depends on array order, not keyword count).
```

**Note on tie-breaking:** The tie-break is by array position, not by any other property of the template. Given the same input, the function always returns the same result — it is fully deterministic. Monotonicity (adding more keywords from the same template still matches that template) holds as a consequence of the scoring logic, but it is not the defining property being tested.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Simulated readings conform to schema

*For any* reading produced by the Simulated_Data_Module (with any injected RNG), the reading SHALL satisfy: `mq135` is an integer in `[100, 900]`, `temperature` has at most one decimal place, `humidity` has at most one decimal place, `timestamp` is a valid ISO 8601 string, `connectionStatus` is a member of `{'CONNECTED', 'SIMULATED', 'DISCONNECTED'}`, `sensorState` is a member of `{'WARMING_UP', 'AVAILABLE', 'DISCONNECTED'}`, and each `trends` field is a member of `{'INCREASING', 'STABLE', 'DECREASING'}`.

**Validates: Requirements 1.1**

---

### Property 2: Interval clamping correctness

*For any* configured interval value `v`, the effective interval used by the Simulated_Data_Module is `v` when `1000 ≤ v ≤ 10000`, and `5000` otherwise.

**Validates: Requirements 1.2**

---

### Property 3: Temperature and humidity stay in bounds

*For any* reading produced by the Simulated_Data_Module (with any injected RNG), `15.0 ≤ temperature ≤ 40.0` and `20.0 ≤ humidity ≤ 95.0`.

**Validates: Requirements 1.3**

---

### Property 4: MQ-135 ADC reading stays in bounds

*For any* reading produced by the Simulated_Data_Module (with any injected RNG), `100 ≤ mq135 ≤ 900`.

**Validates: Requirements 1.4**

---

### Property 5: Boundary reversal invariants (deterministic)

For a simulation driven by a known RNG sequence, three invariants MUST hold:

a) **Range invariant:** Every generated value remains within `[min, max]` for its metric.

b) **Reversal invariant:** When a value is at `max` after tick T, the value at tick T+1 SHALL be strictly less than `max`. When a value is at `min` after tick T, the value at tick T+1 SHALL be strictly greater than `min`.

c) **No permanent boundary:** No metric SHALL return the same boundary value (`min` or `max`) for two consecutive ticks.

These invariants are verified deterministically using an injected RNG that drives the value to the boundary.

**Validates: Requirements 1.4**

---

### Property 6: Alert severity classification is correct and complete

*For any* numeric sensor value `v` and any threshold configuration `{warning: w, critical: c}` where `w < c`, the classifier SHALL produce exactly one of the following outcomes:

- `v > c` → severity is `Critical`
- `w < v ≤ c` → severity is `Warning`
- `v ≤ w` (after a prior Warning or Critical state) → severity is `Info`
- `v ≤ w` (no prior alert) → no alert emitted

Additionally, when `v === c` exactly, the severity SHALL be `Warning` (boundary is Warning, not Critical).

Test domains: `v ∈ [0, 1023]` for MQ-135 ADC; `v ∈ [15.0, 40.0]` for temperature; `v ∈ [0.0, 100.0]` for humidity.

**Validates: Requirements 4.1, 4.2, 4.3**

---

### Property 7: One alert per threshold-crossing event

*For any* sequence of `N` consecutive readings all strictly exceeding the same threshold without an intervening recovery, the Alert_System SHALL emit exactly one alert for the initial crossing, regardless of `N`.

**Validates: Requirements 4.9**

---

### Property 8: Alert lifecycle transitions are valid

*For any* alert, the `status` field SHALL only transition according to the defined lifecycle: `Active → Acknowledged`, `Active → Recovered`, `Acknowledged → Recovered`. No other transitions are permitted, and status SHALL NOT regress (e.g., Recovered → Active is invalid).

**Validates: Requirements 4.9**

---

### Property 9: Keyword matching always returns a template or fallback

*For any* user message string (including empty strings, strings with no matching keywords, and arbitrary Unicode), the keyword-matching function SHALL return either a `ResponseTemplate` or a `FallbackResponse`. The function SHALL never throw, return `null`, or return `undefined`.

**Validates: Requirements 5.4, 5.5**

---

### Property 10: Keyword match selects the highest-scoring template

*For any* message that matches at least two templates with different scores, the function SHALL return the template with the strictly higher score.

**Validates: Requirements 5.4**

---

### Property 11: Keyword match tie-break is by array position

*For any* message that matches two or more templates with equal scores, the function SHALL return the template that appears first in the `templates` array. This result is deterministic and stable across repeated calls with the same inputs.

**Validates: Requirements 5.4**

---

### Property 12: Sensor data staleness check is correct

*For any* sensor reading with timestamp `t` and current time `now`, the Chatbot side panel SHALL display live values when `(now − t) ≤ 5 minutes`, and a placeholder message when `(now − t) > 5 minutes`.

**Validates: Requirements 5.6, 5.7**

---

### Property 13: Dashboard history is bounded to 20 readings

*For any* reading history of length `N`, the chart dataset passed to the Dashboard's SensorChart SHALL contain `min(N, 20)` entries, and when `N > 20` they SHALL be the most recent 20 readings (the oldest entries are evicted, not the newest).

**Validates: Requirements 2.4**

---

### Property 14: In-memory history cap enforced at 1000

*For any* reading history that has reached `MAX_HISTORY_SIZE = 1000` entries, adding one new reading SHALL result in a history of exactly `1000` entries, with the oldest entry removed.

**Validates: Requirements 1.2**

---

### Property 15: Alert severity filter is complete and exclusive

*For any* alert history and any selected severity filter `s ∈ {'Info', 'Warning', 'Critical'}`, every alert in the filtered result SHALL have `severity === s`, and every alert with `severity === s` in the full history SHALL appear in the filtered result.

**Validates: Requirements 4.6**

---

### Property 16: Alert status filter is complete and exclusive

*For any* alert history and any selected status filter `s ∈ {'Active', 'Acknowledged', 'Recovered'}`, every alert in the filtered result SHALL have `status === s`, and every alert with `status === s` in the full history SHALL appear in the filtered result.

**Validates: Requirements 4.5**

---

### Property 17: Service Layer error handling — no unhandled exceptions

*For any* error thrown by the underlying data source (simulated or real), the Service Layer function SHALL return `{ ok: false, error: ServiceError }` and SHALL NOT propagate the exception to the caller.

**Validates: Requirements 9.4**

---

### Property 18: Subscription errors are surfaced, not silently dropped

*For any* error occurring within an active subscription (continuous data stream), the subscription's `SubscriptionCallback` SHALL be called with `{ ok: false, error: ServiceError }`. The subscription SHALL NOT silently stop delivering updates without notifying the subscriber.

**Validates: Requirements 9.4**

---

### Property 19: Analog index label derivation is deterministic and total

*For any* MQ-135 ADC reading value `v ∈ [0, 1023]` and any valid `ExperimentalThresholds` config where `low.max < medium.max`, the `deriveAnalogIndexLabel` function SHALL return exactly one of `'Low'`, `'Medium'`, or `'High'` (experimental labels, not official AQI categories), and SHALL return the same label every time it is called with the same `v` and config.

**Validates: Requirements 2.1**

---

### Property 20: Temporal filter is a subset predicate

*For any* reading history and any selected `TimeWindow`, every reading in the filtered result SHALL have a timestamp within the window, and no reading outside the window SHALL appear in the result. When the filtered result is empty and the history is non-empty, the view SHALL display the no-results message.

**Validates: Requirements 3.3, 3.6**

---

### Property 21: Trend derivation is total and deterministic

*For any* metric and any reading history of length ≥ 1, the `deriveTrend` function SHALL return exactly one of `'INCREASING'`, `'STABLE'`, or `'DECREASING'`, and SHALL return the same value given the same input sequence.

**Validates: Requirements 1.1**

---

## Error Handling

### Service Layer Contract

All service functions return `ServiceResult<T>` — never throw. This is the central error boundary.

```typescript
// Example: SensorService
function getLatestReading(): ServiceResult<SensorReading> {
  try {
    const reading = simulatedDataModule.getLatest();
    return { ok: true, data: reading };
  } catch (cause) {
    return {
      ok: false,
      error: { code: 'SENSOR_READ_ERROR', message: 'Failed to read sensor data', cause }
    };
  }
}
```

### Subscription Error Categories

The `SubscriptionCallback<T>` is the single channel for both data and errors. Three distinct error codes identify the failure category:

| Code | Category | Trigger |
|---|---|---|
| `SUBSCRIPTION_INIT_ERROR` | Startup failure | Error at `subscribe()` call time (bad config, interval rejected) |
| `SUBSCRIPTION_TICK_ERROR` | Per-tick failure | Error generating or delivering a single reading; subscription continues |
| `SUBSCRIPTION_INTERRUPTED` | Fatal interruption | `setInterval` cleared unexpectedly; no future ticks will be delivered |

Consumer-side errors (thrown inside the callback by the caller) are not caught by the subscription — they propagate to the caller's own error boundary.

### Full Error Code Table

| Code | Trigger |
|---|---|
| `SENSOR_READ_ERROR` | Error from data source during `getLatest()` or `getHistory()` |
| `SUBSCRIPTION_INIT_ERROR` | Error establishing the subscription at start |
| `SUBSCRIPTION_TICK_ERROR` | Error during a single tick (recoverable) |
| `SUBSCRIPTION_INTERRUPTED` | Active subscription stopped unexpectedly |
| `ALERT_EVAL_ERROR` | Error during alert classification |
| `CHAT_MATCH_ERROR` | Error during keyword matching |

### UI Error Handling

UI components check `result.ok` before consuming data:

```typescript
const result = sensorService.getLatestReading();
if (!result.ok) {
  // render <ErrorState message={result.error.message} />
  return;
}
// use result.data safely
```

React Error Boundaries wrap each top-level view to catch any rendering errors that escape the Service Layer pattern.

### Simulation Edge Cases

- If the random walk step would take a value outside `[min, max]`, the direction is reversed (not clamped).
- If `new Date().toISOString()` throws, the subscription callback is called with `{ ok: false, error: { code: 'SUBSCRIPTION_TICK_ERROR', ... } }`.
- If the `setInterval` handle is cleared unexpectedly, the callback is called once with `{ ok: false, error: { code: 'SUBSCRIPTION_INTERRUPTED', ... } }`.
- The `setInterval` handle is cleared in `Subscription.unsubscribe()`. Callers MUST invoke this on unmount.

---

## Local Backend (Implemented)

The local backend lives entirely under `backend/` and has no AWS dependency. It is started independently of Vite (`uvicorn app.main:app --reload --app-dir backend`) and is only used when `VITE_SENSOR_SOURCE=websocket`.

**Configuration** (`backend/app/config.py`, read once at import time): `ARDUINO_PORT` (`COM12` by default), `ARDUINO_BAUDRATE` (`115200`), serial timeout, warm-up window, stale threshold, backend host and port. **Frontend configuration** (`src/types/config.ts`) reads `VITE_SENSOR_SOURCE` and `VITE_WS_URL` once; the default URL is `ws://localhost:8000/ws/sensors`. Unknown source values fall back to `simulated`.

**Serial contract**: the Arduino sends one JSON object per line, e.g. `{"device_id":"airsense-01","mq135_adc":195,"temperature_c":25.4,"humidity_pct":48.2}`. `SerialReader` is the only owner of the port; a daemon thread accumulates partial lines, parses JSON, validates `mq135_adc` as an integer `0–1023`, and accepts `temperature_c`/`humidity_pct` only when they are finite numbers. Missing or invalid DHT11 fields become `null` — never `0`. The last valid DHT11 value is retained by `WebSocketSensorSource` when a later message contains `null`.

**HTTP/WebSocket contract**: `GET /api/health`, `GET /api/sensors/latest`, `GET /api/sensors/status`, and `WS /ws/sensors`. Before the first valid reading, `/api/sensors/latest` returns `503` with `NO_READING_AVAILABLE`; no invented reading is emitted to keep the demo functional. `sensorState` is `WARMING_UP` during the configured warm-up window, `AVAILABLE` while readings are fresh, and `DISCONNECTED` when the port is closed; stale-but-connected readings keep their last state while `stale: true` is reported in `/api/sensors/status`.

**Reliability**: a WebSocket `error` or `close` is delivered to subscribers as `ServiceResult` with `SUBSCRIPTION_TICK_ERROR`; reconnection uses exponential backoff from 1 s to 10 s. `unsubscribe()` removes the callback, cancels pending reconnects, and closes the socket when no callbacks remain. An unusable socket factory is reported as `SUBSCRIPTION_INIT_ERROR`. Backend tests use a fake serial class, so they run without Arduino hardware (`26 passed`); frontend tests use a fake `WebSocket` (`websocketSensorSource.test.ts`).

---

## Cloud Data Architecture (Planned, Not Implemented)

The following data architecture is documented here to inform current design decisions (e.g., the `HistoryQuery.before` cursor). **No cloud implementation is required in this stage.**

### Sensor Measurement Storage

Time-series sensor readings will be stored in a **structured relational or time-series database** (SQLite for local development, AWS DynamoDB or Amazon Timestream for cloud deployment). Queries against readings — including filtering by time window, aggregating statistics, and paginating history — will use **structured queries** (SQL or DynamoDB key/range conditions), not vector similarity search.

The `HistoryQuery.before` ISO 8601 cursor in the current Service Layer contract is designed to map directly to a DynamoDB range key condition in Stage 2.

### Knowledge Base Storage

Educational content (Knowledge Center articles) and future sensor interpretation content will be stored in a **vector database** (ChromaDB or Amazon OpenSearch with vector engine). Embeddings will be generated and queried using Amazon Bedrock.

### AI Assistant (Stage 3)

The `ChatServiceAdapter` interface is the boundary. The Stage 3 implementation will replace the keyword-matching adapter with a RAG pipeline:
- User query → embedding via Amazon Bedrock → vector similarity search in ChromaDB/OpenSearch
- Retrieved context + user query → Amazon Bedrock LLM → assistant response
- Sensor readings are looked up via **structured queries**, not vector search

No model credentials, API keys, or Bedrock ARNs are referenced anywhere in the frontend.

---

## Testing Strategy

### Overall Approach

**Dual testing**: unit/example-based tests for specific behaviors and boundaries; property-based tests (PBT) for universal invariants. `fast-check` (TypeScript-native, works with Vitest) is used for PBT.

Each property test runs a minimum of **100 iterations**. For deterministic simulation tests, an injected RNG replaces `Math.random`.

### Accessibility Testing

Accessibility smoke tests use **`jest-axe`** (compatible with Vitest + jsdom). `jest-axe` wraps `axe-core` and integrates directly into Vitest test files via `expect(await axe(container)).toHaveNoViolations()`. Each of the six views has a smoke test asserting zero WCAG 2.1 AA violations.

`@axe-core/react` is not used (it targets browser DevTools, not test runners).

### Test File Layout

```
src/
  utils/__tests__/
    analogIndexLabel.test.ts    // Property 19 + unit tests
    timeFilter.test.ts          // Property 20 + unit tests
    trendDeriver.test.ts        // Property 21 + unit tests
    alertClassifier.test.ts     // Properties 6, 7 + unit tests
  simulation/__tests__/
    simulatedDataModule.test.ts // Properties 1–5 + unit tests
  services/__tests__/
    sensorService.test.ts       // Properties 17, 18 + unit tests
    alertService.test.ts        // Properties 8, 15, 16 + unit tests
    chatService.test.ts         // Properties 9, 10, 11 + unit tests
  context/__tests__/
    SensorContext.test.tsx      // Properties 13, 14 + unit tests
  components/__tests__/
    AlertCard.test.tsx          // Severity: color + icon + text label (not color alone)
  views/__tests__/
    Dashboard.test.tsx          // No AQI label; "experimental" label; chart slice
    AnalysisView.test.tsx       // Edge cases: empty history, no-results message
    AlertsView.test.tsx         // Alert lifecycle: Active / Acknowledged / Recovered
    AssistantView.test.tsx      // Integration: timer-based response; demo label; staleness (Prop 12)
    Sidebar.test.tsx            // Collapse / expand; mobile drawer; active route
    AccessibilitySmoke.test.tsx // axe/jest-axe smoke test on all 6 views (WCAG 2.1 AA)
```

---

## Folder and File Structure

```
src/
├── App.tsx
├── main.tsx
├── vite-env.d.ts
│
├── types/
│   ├── sensor.ts       # ConnectionStatus, SensorState, Trend, SensorReading
│   ├── alert.ts        # Severity, SensorType, AlertStatus, AlertThresholds,
│   │                   # ThresholdConfig, Alert, SensorAlertState, AlertSystemState
│   ├── chat.ts         # MessageAuthor, ChatMessage, ResponseTemplate, ChatTopic,
│   │                   # FallbackResponse, ChatServiceAdapter
│   ├── service.ts      # ServiceResult, ServiceError, Subscription, SubscriptionCallback
│   └── config.ts       # SimulationConfig (with rng?), SIMULATION_DEFAULTS,
│                       # DEFAULT_THRESHOLDS, EXPERIMENTAL_ADC_THRESHOLDS,
│                       # MAX_HISTORY_SIZE, DASHBOARD_CHART_SIZE,
│                       # HistoryQuery, TimeWindow, RouteConfig, ExperimentalThresholds,
│                       # DataSourceType, getSensorSourceConfig, DEFAULT_WEBSOCKET_URL
│
├── simulation/
│   ├── simulatedDataModule.ts   # Boundary-reversal random walk; injectable RNG
│   └── __tests__/
│       └── simulatedDataModule.test.ts
│
├── services/
│   ├── sensorDataSource.ts  # SensorDataSource interface
│   ├── websocketSensorSource.ts
│   ├── sensorService.ts     # configureSensorSource/resolveSensorSource + stable API
│   ├── alertService.ts
│   ├── chatService.ts
│   └── __tests__/
│       ├── sensorService.test.ts
│       ├── websocketSensorSource.test.ts
│       ├── alertService.test.ts
│       └── chatService.test.ts
│
├── context/
│   ├── SensorContext.tsx   # Deduplicates by id; StrictMode-safe
│   ├── AlertContext.tsx    # Deduplicates alerts by id; unacknowledgedCount = Active only
│   └── ChatContext.tsx
│
├── hooks/
│   ├── useSensor.ts
│   ├── useAlerts.ts
│   └── useChat.ts
│
├── components/
│   ├── MetricCard/
│   ├── SensorChart/
│   ├── OverlayChart/
│   ├── AlertCard/
│   ├── AlertList/
│   ├── Sidebar/
│   ├── SidebarNavLink/
│   ├── AppHeader/        # Clock updates every minute (not every second)
│   ├── SimulatedBanner/
│   ├── DemoBanner/
│   ├── ConnectionStatusBadge/
│   ├── SensorStateBadge/
│   ├── TrendIndicator/
│   ├── AnalogIndexLabel/
│   ├── MessageBubble/
│   ├── TypingIndicator/
│   ├── MessageInput/
│   ├── SensorSidePanel/
│   ├── TimeFilterBar/
│   ├── SeverityFilterBar/
│   ├── AlertStatusFilterBar/
│   ├── EmptyState/
│   ├── KnowledgeSection/   # Accepts optional references: Reference[]
│   └── TableOfContents/
│
├── views/
│   ├── Dashboard/
│   ├── Analysis/
│   ├── Alerts/
│   ├── Assistant/
│   ├── KnowledgeCenter/    # Four sections with bibliographic references
│   ├── About/
│   └── NotFound/
│
├── utils/
│   ├── analogIndexLabel.ts
│   ├── trendDeriver.ts
│   ├── timeFilter.ts
│   ├── alertClassifier.ts
│   └── formatters.ts
│
├── constants/
│   └── chatTemplates.ts
│
└── styles/
    ├── tokens.css
    ├── typography.css
    └── global.css

backend/
├── app/
│   ├── config.py
│   ├── models.py
│   ├── serial_reader.py
│   └── main.py
├── tests/
│   ├── test_serial_reader.py
│   └── test_api.py
├── requirements.txt
└── .env.example

.env.example (frontend: VITE_SENSOR_SOURCE, VITE_WS_URL)
```

---

## Routing Design

```typescript
const routes: RouteConfig[] = [
  { path: '/',          label: 'Dashboard',    icon: LayoutDashboard },
  { path: '/analysis',  label: 'Análisis',     icon: BarChart2       },
  { path: '/alerts',    label: 'Alertas',      icon: Bell            },
  { path: '/assistant', label: 'Asistente',    icon: MessageCircle   },
  { path: '/knowledge', label: 'Conocimiento', icon: BookOpen        },
  { path: '/about',     label: 'Acerca de',    icon: Info            },
];
// '*' renders NotFoundView
```

Providers wrap in this order: `SensorProvider → AlertProvider → ChatProvider`.

---

## State Management

No external state library. State lives in three React Contexts.

### SensorContext

```typescript
interface SensorContextValue {
  latestReading: SensorReading | null;
  readingHistory: SensorReading[];     // sliding window, max 1000
  connectionStatus: ConnectionStatus;  // global — NOT stored on SensorReading
  isLoading: boolean;
  error: ServiceError | null;
}
```

`SensorProvider` configures the source once at module load from `getSensorSourceConfig()`. The initial `connectionStatus` is `SIMULATED` for the simulated source and `DISCONNECTED` for the websocket source; it becomes `CONNECTED` only when a reading with `connectionStatus: 'CONNECTED'` arrives. Failed socket results set it back to `DISCONNECTED` when `sensorService.isConnected()` is false. This keeps connection state separate from readings and avoids claiming a sensor is connected merely because the transport is open.

### AlertContext

```typescript
interface AlertContextValue {
  alerts: Alert[];                     // full session history, newest first
  unacknowledgedCount: number;         // alerts.filter(a => a.status === 'Active').length
  acknowledge: (id: string) => void;
  error: ServiceError | null;
}
```

Alerts are deduplicated by `id` before appending. This guards against React StrictMode double-invocation.

### ChatContext

```typescript
interface ChatContextValue {
  messages: ChatMessage[];
  isTyping: boolean;
  submit: (text: string) => void;
  error: ServiceError | null;
}
```

---

## Chart.js Integration

Registered once in `src/main.tsx`: `CategoryScale`, `LinearScale`, `PointElement`, `LineElement`, `Title`, `Tooltip`, `Legend`.

View components never import from `chart.js` or `react-chartjs-2` directly.

- `animation: false` on live-update charts.
- X-axis labels formatted as `HH:mm:ss`.
- Colors from CSS token values.
- `OverlayChart` datasets use unique `borderColor` + unique `borderDash` patterns.

---

## Accessibility Design

- Severity: color + distinct Lucide icon + visible text label (never color alone).
- Charts: `role="img"` + descriptive `aria-label`.
- Filter groups: `role="group"` + `aria-label`.
- Mobile sidebar: `aria-modal="true"` + focus trap.
- Active nav: `aria-current="page"` via React Router `NavLink`.
- `MessageInput`: explicit `<label>` linked via `htmlFor`.
- All views: zero WCAG 2.1 AA violations (verified by `jest-axe`).

---

## Technical Risks and Pending Decisions

| Risk / Decision | Status | Rationale |
|---|---|---|
| **Backend framework (Flask vs FastAPI)** | Pending — out of scope for Stage 1 | FastAPI preferred for Stage 2 (async, Pydantic, OpenAPI). Deferred. |
| **IoT ingestion (IoT Core vs HTTP polling)** | Pending — out of scope for Stage 1 | Evaluated in Stage 2 based on latency and cost. |
| **DynamoDB vs relational DB** | Pending | `HistoryQuery.before` cursor is designed for DynamoDB range queries. Deferred to Stage 2. |
| **Amazon Bedrock RAG** | Planned for Stage 3 | `ChatServiceAdapter` is the only contract the UI knows. No credentials in frontend. |
| **Structured vs vector queries for sensor data** | Decided: structured queries | Sensor readings are queried by time range (structured). Vector search is for knowledge base only. |
| **Injected RNG for simulation** | Decided | `SimulationConfig.rng?: () => number` enables deterministic tests. Defaults to `Math.random`. |
| **Clock update interval in AppHeader** | Decided: every minute | Precision-per-second is not needed; reduces unnecessary re-renders. |
| **Accessibility test framework** | Decided: `jest-axe` | Compatible with Vitest + jsdom. `@axe-core/react` targets browser DevTools, not test runners. |
| **Fast-check seed in CI** | Recommended | Set `FC_GLOBAL_SEED` env var for reproducible PBT failures across CI runs. |
| **No global air quality indicator** | Decided | No composite AQI or aggregate index is derived or displayed. Each metric (MQ-135 ADC, temperature, humidity) is shown independently with experimental labels. |

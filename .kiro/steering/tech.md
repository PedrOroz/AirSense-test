# AirSense — Technical Stack & Architecture

## Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + TypeScript |
| Build tool | Vite |
| Routing | React Router v6 |
| Charts | react-chartjs-2 + Chart.js |
| Icons | Lucide React |
| Styling | CSS Modules + CSS custom properties |
| State | React Context + custom hooks (no external state library) |
| Testing | Vitest + jsdom + Testing Library + fast-check (PBT) |

## Three-Layer Architecture

```
UI Layer (Views + Reusable Components)
    │  only calls
    ▼
Service Layer  (src/services/)
    │  implements
    ▼
Data Source  (src/simulation/)
```

**Rule:** UI components must never import from `src/simulation/` directly. All data access goes through the Service Layer. Swapping the data source (simulated → real API) requires changing only the Service Layer implementation.

## Directory Structure

```
src/
├── types/           # Shared TypeScript interfaces and types
│   ├── sensor.ts
│   ├── alert.ts
│   ├── chat.ts
│   ├── service.ts
│   └── config.ts
├── simulation/      # SimulatedDataModule (the only file that changes when going live)
├── services/        # SensorService, AlertService, ChatService
├── context/         # SensorContext, AlertContext, ChatContext + providers
├── hooks/           # useSensor, useAlerts, useChat (thin context wrappers)
├── utils/           # Pure functions: alertClassifier, trendDeriver, timeFilter, formatters, analogIndexLabel
├── constants/       # chatTemplates, thresholds, routes
├── components/      # Reusable UI components, each in its own folder with .module.css
├── views/           # One folder per view (Dashboard, Analysis, Alerts, Assistant, KnowledgeCenter, About)
└── styles/          # tokens.css, typography.css, global.css
```

## Key TypeScript Contracts

### Service Layer — always returns `ServiceResult<T>`, never throws

```typescript
type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ServiceError };

interface ServiceError {
  code: string;
  message: string;
  cause?: unknown;
}
```

### Subscription — continuous data stream

```typescript
interface Subscription {
  unsubscribe: () => void;
}
type SubscriptionCallback<T> = (result: ServiceResult<T>) => void;
```

`unsubscribe()` must be called on component unmount to prevent memory leaks.

### Core sensor reading shape

```typescript
interface SensorReading {
  mq135: number;           // raw ADC integer 0–1023 (NOT CO₂, NOT AQI)
  temperature: number;     // float, 1 decimal, °C
  humidity: number;        // float, 1 decimal, %
  timestamp: string;       // ISO 8601
  connectionStatus: ConnectionStatus;
  sensorState: SensorState;
  trends: { mq135: Trend; temperature: Trend; humidity: Trend };
}
```

### Alert shape

```typescript
interface Alert {
  id: string;              // uuid
  severity: Severity;      // 'Info' | 'Warning' | 'Critical'
  status: AlertStatus;     // 'Active' | 'Acknowledged' | 'Recovered'
  sensorType: SensorType;
  measuredValue: number;
  warningThreshold: number;
  criticalThreshold: number;
  timestamp: string;
  acknowledgedAt?: string;
  recoveredAt?: string;
  recommendation: string;  // ≤ 100 chars
}
```

## Simulation Engine Rules

- **Random walk with boundary reversal** (not clamping) to avoid boundary clustering.
- Ranges: `mq135` [100, 900] step 30 · `temperature` [15.0, 40.0] step 0.5 · `humidity` [20.0, 95.0] step 1.0.
- Interval: clamped to [1000, 10000] ms; falls back to 5000 ms if out of range.
- `ConnectionStatus` is always `'SIMULATED'` in simulation mode.
- `SensorState` derives from uptime: `WARMING_UP` for the first 30 s, then `AVAILABLE`.
- Trend computed from last 6 readings (avg of last 3 vs avg of prev 3); returns `'STABLE'` when history < 6.

## Alert Classification Algorithm (pure function)

Strict `>` comparisons. The boundary value exactly equal to `critical` is classified as **Warning**, not Critical.

```
value > critical       → Critical  (emit if previous state ≠ Critical)
value > warning        → Warning   (emit if previous state ≠ Warning)
value ≤ warning
  + prev was Warning/Critical → Info (recovery event, always emit)
  + prev was Normal           → no alert
```

Alert lifecycle: `Active → Acknowledged`, `Active → Recovered`, `Acknowledged → Recovered`. Status never regresses.

## History Caps

- In-memory reading history: **1000 readings** (`MAX_HISTORY_SIZE`). Oldest evicted on overflow.
- Dashboard chart: always the last **20 readings** (`DASHBOARD_CHART_SIZE`).

## Default Thresholds (all experimental)

```typescript
const DEFAULT_THRESHOLDS = {
  mq135:       { warning: 500, critical: 750 },  // ADC analog index
  temperature: { warning: 30,  critical: 36  },  // °C
  humidity:    { warning: 70,  critical: 85  },  // % RH
};
```

## Chart.js Setup

Register these elements once in `src/main.tsx`:
`CategoryScale`, `LinearScale`, `PointElement`, `LineElement`, `Title`, `Tooltip`, `Legend`.

View components must never import from `chart.js` or `react-chartjs-2` directly — always use the `SensorChart` / `OverlayChart` wrapper components.

## CSS Design System

Styles live in `src/styles/`:
- `tokens.css` — Theme_Palette custom properties (colors, spacing, radii).
- `typography.css` — heading, body, label role classes.
- `global.css` — CSS reset + AppShell grid.

Component-level styles use **CSS Modules** (`.module.css` co-located with the component). Never use inline styles for severity colors — always use a CSS module class driven by a prop.

## Testing Conventions

- **Property-Based Tests (PBT):** Use `fast-check`. Co-locate with the implementation file (e.g., `alertClassifier.test.ts` next to `alertClassifier.ts`).
- **Unit/integration tests:** Vitest + Testing Library.
- **Accessibility smoke tests:** `jest-axe` or `@axe-core/react` on each view — zero WCAG 2.1 AA violations.
- Run all tests with: `npx vitest --run`

## Routing

Six routes defined in `src/App.tsx`:

| Path | View |
|---|---|
| `/` | DashboardView |
| `/analysis` | AnalysisView |
| `/alerts` | AlertsView |
| `/assistant` | AssistantView |
| `/knowledge` | KnowledgeCenterView |
| `/about` | AboutView |
| `*` | NotFoundView |

Providers wrap in this order: `SensorProvider → AlertProvider → ChatProvider`.

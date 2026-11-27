# AirSense — Coding Standards & Conventions

## TypeScript

- **Strict mode on.** No `any`, no type assertions (`as X`) unless unavoidable and commented.
- Prefer `interface` for object shapes, `type` for unions and aliases.
- Export types from `src/types/` only — never define shared types inline in component or service files.
- All function parameters and return values must be explicitly typed.
- Use `const` by default; `let` only when reassignment is necessary.

## React

- **Functional components only.** No class components.
- One component per file. File name matches the component name exactly (PascalCase).
- Each reusable component lives in its own folder: `src/components/ComponentName/ComponentName.tsx` + `ComponentName.module.css`.
- Views live in `src/views/ViewName/ViewNameView.tsx`.
- Props interfaces are defined in the same file as the component, named `<ComponentName>Props`.
- Never pass raw context objects as props — consume context through the custom hooks (`useSensor`, `useAlerts`, `useChat`).
- Always call `unsubscribe()` from `Subscription` objects inside the `useEffect` cleanup function.

## State Management

- State lives in React Context providers (`SensorContext`, `AlertContext`, `ChatContext`).
- Derived values (filtered lists, sliced history, counts) are computed inside hooks or components — never stored in context.
- No external state libraries (no Redux, Zustand, Jotai, etc.).

## Service Layer

- Every service function returns `ServiceResult<T>` — **never throw**, never return `null` or `undefined`.
- Wrap all external calls (simulation module, future API) in `try/catch` and convert to `{ ok: false, error: ServiceError }`.
- Error `code` values must match the defined error code table in the design (`SENSOR_READ_ERROR`, `SUBSCRIPTION_ERROR`, etc.).
- Subscription callbacks must always be called — errors surface through the callback, not silently dropped.

## Pure Utility Functions

Files in `src/utils/` must be **pure functions** with no side effects and no imports from React, services, or contexts.

Each utility file has a co-located property-based test file (e.g., `alertClassifier.ts` → `alertClassifier.test.ts`).

## CSS & Styling

- CSS Modules for all component styles. Class names in camelCase inside the module.
- Global design tokens (colors, spacing, radii, font sizes) are CSS custom properties defined in `src/styles/tokens.css`. Reference them as `var(--token-name)` — never hardcode hex values or px sizes in component stylesheets.
- **Never use inline styles** for severity colors or any design-token-driven property. Use a CSS module class toggled by a prop.
- Responsive breakpoint: mobile < 768 px, desktop ≥ 768 px. The layout must work from 320 px to 1920 px.
- Dark/light theme support via CSS custom properties; no JavaScript theme switching.

## Accessibility (WCAG 2.1 AA)

- Severity and status must be communicated through **color + icon + text label** — never color alone.
- Every interactive element has an accessible label: `aria-label`, `aria-labelledby`, or a visible `<label>` linked via `htmlFor`.
- Chart containers use `role="img"` + `aria-label` describing the data shown.
- Filter pill groups use `role="group"` + `aria-label`.
- Active nav links use `aria-current="page"` (provided automatically by React Router `NavLink`).
- Mobile sidebar drawer uses `aria-modal="true"` and traps focus while open.
- Hamburger button uses `aria-expanded` and `aria-controls="sidebar"`.
- Each view must pass an axe-core smoke test with zero WCAG 2.1 AA violations.

## Naming Conventions

| Artifact | Convention | Example |
|---|---|---|
| Components | PascalCase | `MetricCard`, `AlertCard` |
| Views | PascalCase + `View` suffix | `DashboardView` |
| Hooks | camelCase + `use` prefix | `useSensor`, `useAlerts` |
| Contexts | PascalCase + `Context` suffix | `SensorContext` |
| Providers | PascalCase + `Provider` suffix | `SensorProvider` |
| Utility functions | camelCase | `deriveAnalogIndexLabel`, `classifyReading` |
| Types / Interfaces | PascalCase | `SensorReading`, `Alert` |
| CSS module classes | camelCase | `.metricCard`, `.severityWarning` |
| Constants | SCREAMING_SNAKE_CASE | `MAX_HISTORY_SIZE`, `DEFAULT_THRESHOLDS` |
| Test files | Same name as subject + `.test.ts(x)` | `alertClassifier.test.ts` |

## Forbidden Patterns

- ❌ `import ... from 'src/simulation/'` inside any UI component or view.
- ❌ Labels "Good", "Moderate", "Poor", "AQI", "CO₂ concentration" anywhere in UI copy or code comments.
- ❌ Inline styles for severity or status colors.
- ❌ `any` type without a justification comment.
- ❌ Throwing errors from service functions — always return `ServiceResult`.
- ❌ Importing `chart.js` or `react-chartjs-2` directly in view or component files — use `SensorChart`/`OverlayChart` wrappers.
- ❌ Storing derived/computed values in React Context.
- ❌ Class components.

## Testing

- **Property-Based Tests** use `fast-check` and are co-located with the utility/service they test.
- Property tests document the property name and the requirement IDs they validate (matching the spec design doc).
- **Unit tests** use Vitest + Testing Library. Test behavior, not implementation details.
- **Accessibility tests** use `jest-axe` on each of the six views.
- All tests run with: `npx vitest --run`
- Tests must pass before any PR/commit that touches the corresponding source file.

## Comments & Documentation

- Public functions in `src/utils/` and `src/services/` get a JSDoc comment describing parameters, return value, and any important invariants.
- Inline comments explain *why*, not *what*. Avoid redundant comments that restate the code.
- Any threshold value used in comparisons must include a comment marking it as experimental: `// experimental threshold — not an official safety limit`.
- The `mq135` field in any interface or variable declaration must be commented as: `// raw ADC integer (0–1023) — NOT CO₂ concentration, NOT AQI`.

## Git & Commits

- Commit message format: `<type>(<scope>): <short description>` — e.g., `feat(alertService): add recovery transition`, `fix(simulation): correct boundary reversal direction`.
- Types: `feat`, `fix`, `test`, `refactor`, `style`, `docs`, `chore`.
- One logical change per commit. Property-based tests for a utility are committed together with the utility implementation.

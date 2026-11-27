# AirSense

Classroom environmental monitoring dashboard. The frontend is a React + TypeScript + Vite SPA; the optional local backend is a FastAPI + PySerial reader for an Arduino UNO R3.

## Quick start

```bash
npm install
npm run dev          # simulated data source (default)
npm test             # frontend unit and property tests
npm run typecheck
npm run lint
```

## Real Arduino readings

```bash
python3 -m pip install -r backend/requirements.txt
ARDUINO_PORT=COM12 python3 -m uvicorn app.main:app --reload --app-dir backend
```

Copy `.env.example` to `.env` and set `VITE_SENSOR_SOURCE=websocket` before starting Vite. `VITE_WS_URL` defaults to `ws://localhost:8000/ws/sensors`. The backend exposes `/api/health`, `/api/sensors/latest`, `/api/sensors/status`, and `/ws/sensors`. The MQ-135 is reported as a raw ADC index (0–1023); an invalid DHT11 reading stays unavailable (`null`) and is never shown as zero.

---

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

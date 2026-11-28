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

Copy `.env.example` to `.env` and set `VITE_SENSOR_SOURCE=websocket` before starting Vite. `VITE_WS_URL` defaults to `ws://localhost:8000/ws/sensors`. `VITE_API_URL` points the Analysis history tab to the REST API (default `http://localhost:8001`). The backend exposes `/api/health`, `/api/sensors/latest`, `/api/sensors/status`, `/ws/sensors`, and the history endpoints below. The MQ-135 is reported as a raw ADC index (0–1023); it is never converted to ppm, CO₂ or AQI. The DHT11 physical integration is still pending: invalid readings stay unavailable (`null`) and are never shown as zero.

## Bedrock assistant

The Assistant view uses local templates by default. Set `VITE_CHAT_SOURCE=remote`, `VITE_CHAT_API_URL` to the local backend (`http://127.0.0.1:8001/api`) and optionally `VITE_CHAT_MODEL_NAME` before starting Vite to send `POST /api/chat` to the backend. The backend forwards the message to the `airsense-chat` Lambda configured by `CHAT_API_URL` (for example `https://7isjnpp1c0.execute-api.us-east-1.amazonaws.com`) and returns its `{reply}` to the SPA. That Lambda uses Claude Haiku 4.5 on Bedrock and can call the read API tools for latest readings, history, statistics and device status. It answers from the cloud `airsense_readings` table; local Arduino readings only reach it after ingestion through the IoT/ingest path. `CHAT_API_URL` may also point to the API Gateway base URL directly if the backend proxy is not needed.

## Persistent history

Every valid reading received from the Arduino is stored in a local SQLite file. Simulated readings are never persisted. Records are retained indefinitely; there is no automatic or manual deletion in this phase.

With `IOT_PUBLISH_ENABLED=true`, the same reading is also published over MQTT/TLS to AWS IoT Core on `IOT_TOPIC`, using the certificate and key in `IOT_CERT_PATH`/`IOT_KEY_PATH` and the root CA in `IOT_CA_PATH`. This reuses the backend's single serial connection, so the dashboard and the cloud ingestion path do not compete for the Arduino port. When publishing is disabled the backend only writes locally.

The database path is resolved from `DATABASE_PATH` (default `data/airsense.db`) relative to `backend/` unless it is absolute. The file persists across backend restarts. `DEFAULT_DEVICE_ID` is the identity used for both local storage and cloud publishing, even if the Arduino message includes a `device_id`. `DATABASE_QUEUE_MAX_SIZE`, `DATABASE_BATCH_SIZE` and `DATABASE_BUSY_TIMEOUT_MS` tune the asynchronous writer; when the queue is full the oldest pending reading is discarded and logged, and the count is exposed by `PersistenceService.discarded_readings`.

Schema: `sensor_readings(id, device_id, mq135_adc, temperature_c, humidity_pct, measured_at, received_at, source, ingest_key)` with an `UNIQUE` constraint on `ingest_key` (a backend-generated UUID). `measured_at` is the UTC instant assigned by the backend when the reading arrives; the Arduino JSON has no sensor timestamp. `temperature_c` and `humidity_pct` are nullable. No event identifier is sent by the Arduino, so re-sends are not deduplicated in this phase.

### History endpoints

- `GET /api/history/readings?device_id=&start=&end=&metric=&limit=100&offset=0` — paginated readings (`items`, `total`, `limit`, `offset`, `has_more`). `start`/`end` are ISO 8601; `metric` is `mq135`, `temperature` or `humidity`.
- `GET /api/history/stats?device_id=&start=&end=` — `total_readings`, first/last measurement and `avg`, `min`, `max`, `count` per metric. Null DHT11 values are excluded; without valid samples the statistics are `null`.
- `GET /api/history/export?device_id=&start=&end=&metric=` — streaming `text/csv` download (`airsense_history.csv`) with one row per reading.
- `GET /api/history/summary?device_id=` — totals, devices, first/last measurement, latest reading and per-metric statistics.

The Analysis view keeps its real-time charts unchanged and adds a separate "Historial" tab for persistent queries, filters, statistics and CSV export.

## AWS hosting and remote sensor source

Set `VITE_SENSOR_SOURCE=remote` to make the SPA poll `GET /readings/latest` on API Gateway every `VITE_SENSOR_POLL_INTERVAL_MS` milliseconds (default `5000`). `VITE_API_URL` is the API Gateway base URL and `VITE_DEVICE_ID` selects the device. Simulated and WebSocket modes remain unchanged.

The `AirsenseFrontendStack` CDK stack uploads `dist/` to a versioned private S3 bucket, serves it through CloudFront with origin access control, redirects HTTP to HTTPS, maps 403/404 responses to `/index.html` for SPA routes, and invalidates `/*` on every deployment. No custom domain is used.

```bash
VITE_SENSOR_SOURCE=remote VITE_API_URL=https://7isjnpp1c0.execute-api.us-east-1.amazonaws.com npm run build
cd infrastructure
AWS_PROFILE=airsense AWS_DEFAULT_REGION=us-east-1 npx cdk deploy AirsenseFrontendStack --require-approval never
```

Deploying the frontend stack also adds its exact CloudFront domain to the API CORS allowlist; redeploy `AirsenseApiStack` after the first frontend deployment.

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

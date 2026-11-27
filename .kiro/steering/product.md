# AirSense — Product Context

## What is AirSense?

AirSense is a classroom environmental monitoring dashboard. It collects data from an MQ-135 analog gas sensor, a DHT11 temperature/humidity sensor, and displays that data through a React single-page application. The data source is selected at build time with `VITE_SENSOR_SOURCE`: `simulated` (default, frontend simulation module) or `websocket` (local FastAPI backend reading Arduino over serial). Views and contexts consume the same `sensorService` contract in both modes.

The project is aligned with the UN Sustainable Development Goals:
- **ODS 3 (Good Health and Well-being):** Improving indoor air quality awareness in educational spaces.
- **ODS 11 (Sustainable Cities and Communities):** Contributing to healthier, more livable learning environments.

## Target Users

- **Teachers:** Monitor classroom conditions at a glance without technical knowledge.
- **School administrators:** Track environmental trends and respond to alerts.
- **Students:** Understand the relationship between air quality and their learning environment.

## Sensor Disclaimer (Critical)

> The MQ-135 sensor produces a **raw ADC value (0–1023)**. AirSense does **not** claim to measure CO₂ concentration precisely, nor does it compute or display an official Air Quality Index (AQI). All threshold values are configurable experimental parameters used for demonstration purposes only. Temperature and humidity thresholds are similarly experimental and are not presented as universal health or safety limits.

This disclaimer must be respected in all UI copy, documentation, and code comments. Labels like "Good", "Moderate", "Poor", or "AQI" must **never** appear in the application.

## Six Views

| View | Purpose |
|---|---|
| **Dashboard** | At-a-glance current readings (MQ-135 ADC index, temperature, humidity), trend indicators, last 20 readings chart, and last 10 alerts |
| **Analysis** | Full historical chart with time-window filter (10 min, 30 min, 1 hour, session) and optional overlay mode |
| **Alerts** | Complete alert history with severity and status filters; acknowledge action |
| **Assistant** | Keyword-matching demo chatbot with live sensor side panel and persistent "Demo — not connected to AI" notice |
| **Knowledge Center** | Static educational content about MQ-135, DHT11, air quality concepts, and classroom ventilation |
| **About** | Project description, hardware list, ODS alignment, and future development stages |

## Future Stages

The simulation-first architecture explicitly anticipates:
1. **Backend integration** — Local FastAPI + PySerial backend and WebSocket adapter are available today; calibration and persistent history are the remaining work.
2. **Cloud deployment** — AWS IoT Core ingestion, DynamoDB storage, Lambda processing.
3. **AI assistant** — Replace keyword matching with a real RAG-based assistant connected to the Knowledge Center content.

## Hardware (physical prototype)

- Arduino UNO R3
- MQ-135 gas sensor (analog, ADC 0–1023)
- DHT11 temperature and humidity sensor (accuracy: ±2 °C / ±5 % RH; invalid reads stay unavailable, never zero)
- LCD screen for local display
- LED indicators
- Buzzer for local alerts

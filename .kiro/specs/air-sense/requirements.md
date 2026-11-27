# Requirements Document

## Introduction

AirSense is an intelligent environmental monitoring web platform focused on classroom spaces. The system collects sensor data (air quality, temperature, humidity) from an Arduino UNO R3 connected via USB to a gateway computer and presents it through a single-page application (SPA). The frontend selects between simulated data and a local FastAPI WebSocket backend through `VITE_SENSOR_SOURCE`; cloud infrastructure and AI-powered features remain future stages.

The platform supports the United Nations Sustainable Development Goals ODS 3 (Good Health and Well-being) and ODS 11 (Sustainable Cities and Communities).

---

## Glossary

- **AirSense**: The name of the web platform described in this document.
- **SPA**: Single-Page Application — a web application that loads a single HTML page and dynamically updates content without full page reloads.
- **Dashboard**: The main monitoring view displaying real-time environmental readings and status.
- **Sensor_Module**: The hardware unit comprising an Arduino UNO R3, MQ-135 sensor, DHT11 sensor, LCD screen, LED indicators, and buzzer.
- **MQ-135_Reading**: The raw analog value (0–1023) produced by the MQ-135 gas sensor. It indicates relative air quality and SHALL NOT be presented as an exact CO₂ concentration or official AQI value.
- **AQI**: Air Quality Index — an official governmental air quality standard. AirSense does NOT compute or display official AQI values.
- **DHT11_Reading**: Temperature (°C) and relative humidity (%) values produced by the DHT11 sensor. When the sensor does not provide a valid value, the value SHALL be `null` and SHALL NOT be interpreted as zero.
- **Simulated_Data_Module**: The frontend module responsible for generating realistic sensor readings in the absence of a physical backend connection.
- **Alert**: A notification triggered when a sensor reading crosses a defined threshold.
- **Severity**: The classification of an Alert as one of: Info, Warning, or Critical.
- **Service_Layer**: The frontend abstraction layer that isolates data-fetching logic from UI components, enabling future substitution of data sources without modifying visual components.
- **Chatbot_Interface**: The conversational UI component of the Asistente AirSense section. In this stage it is a visual demo with no live AI processing.
- **Knowledge_Center**: The static documentation section containing reference material about sensors, air quality concepts, and ventilation.
- **RAG**: Retrieval-Augmented Generation — an AI architecture planned for a future stage.
- **Connection_Status**: An indicator of whether the Sensor_Module is reachable. Possible values: Connected, Simulated, Disconnected.
- **Theme_Palette**: The approved color set: Forest Green #234B38, Natural Green #4F8060, Soft Green #DCEBDD, Cream Background #F7F7F0, White #FFFFFF, Warning #E5A33D, Alert #D95757.

---

## Requirements

### Requirement 1: Simulated Data Generation

**User Story:** As a developer, I want the platform to generate realistic simulated sensor data, so that the application is fully functional and demonstrable without a physical backend connection.

#### Acceptance Criteria

1. THE Simulated_Data_Module SHALL generate readings that include: MQ-135_Reading (integer 0–1023), temperature in °C (float to one decimal place), relative humidity in % (float to one decimal place), an ISO 8601 timestamp, and a Connection_Status value of either SIMULATED or CONNECTED.
2. WHEN the SPA initializes, THE Simulated_Data_Module SHALL begin producing new readings at a configurable interval between 1 second and 10 seconds inclusive. IF the configured interval is outside this range, THEN THE Simulated_Data_Module SHALL fall back to a default interval of 5 seconds.
3. THE Simulated_Data_Module SHALL produce temperature values in the realistic range of 15°C to 40°C and humidity values in the range of 20% to 95%.
4. THE Simulated_Data_Module SHALL produce MQ-135_Reading values in the range of 100 to 900 to represent varying air quality conditions.
5. THE Simulated_Data_Module SHALL be isolated behind the Service_Layer so that replacing it with a real API client requires no changes to UI components.
6. WHEN the Simulated_Data_Module is active, THE SPA SHALL set Connection_Status to SIMULATED and SHALL display a non-dismissible banner visible on every view of the SPA identifying all readings as simulated.

---

### Requirement 2: Dashboard View

**User Story:** As a teacher or school administrator, I want a real-time dashboard showing current environmental conditions, so that I can assess classroom air quality at a glance.

#### Acceptance Criteria

1. THE Dashboard SHALL display the current MQ-135_Reading value with a qualitative label (e.g., Good, Moderate, Poor) derived from configurable threshold ranges.
2. THE Dashboard SHALL display the current temperature (°C) and relative humidity (%).
3. THE Dashboard SHALL display the current Connection_Status.
4. THE Dashboard SHALL display at least one time-series chart showing the evolution of MQ-135_Reading, temperature, and humidity over the most recent 20 readings held in memory.
5. THE Dashboard SHALL display a list of the 10 most recent Alerts, showing severity, timestamp, and a description of no more than 100 characters for each.
6. THE Dashboard SHALL display a summary section that includes the current qualitative label, the current temperature value, and the current humidity value.
7. WHEN a new reading is produced by the Simulated_Data_Module, THE Dashboard SHALL automatically update all displayed values within 5 seconds without requiring any user action or full page reload.
8. THE Dashboard SHALL NOT present MQ-135_Reading as an exact CO₂ concentration or as an official AQI value.

---

### Requirement 3: Analysis View

**User Story:** As a school administrator, I want to explore historical sensor data with charts and time filters, so that I can identify patterns and compare environmental conditions over time.

#### Acceptance Criteria

1. THE Analysis_View SHALL display separate time-series charts for MQ-135_Reading, temperature, and humidity using all readings available in the in-memory history.
2. THE Analysis_View SHALL provide temporal filter controls allowing the user to select one of the following time windows: last 10 minutes, last 30 minutes, last hour, or full session.
3. WHEN a temporal filter is applied, THE Analysis_View SHALL update all charts to display only readings whose timestamp falls within the selected time window.
4. THE Analysis_View SHALL provide an overlay mode that renders at least two sensor metrics on a single chart with a common time axis, with each metric visually distinguished by a unique color and line style.
5. WHEN the in-memory reading history is empty, THE Analysis_View SHALL display a message stating that no data has been recorded yet and that readings will appear once the sensor begins transmitting.
6. WHEN the in-memory reading history is non-empty but the selected filter window contains no readings, THE Analysis_View SHALL display a message indicating that no readings were recorded during the selected period.

---

### Requirement 4: Alerts System

**User Story:** As a teacher, I want to receive and review alerts when environmental conditions exceed safe thresholds, so that I can take corrective action to protect students' health.

#### Acceptance Criteria

1. WHEN a MQ-135_Reading, temperature, or humidity value strictly exceeds its configurable Warning threshold, THE Alert_System SHALL generate an Alert containing: severity (Info, Warning, or Critical), sensor type, measured value, Warning threshold value, Critical threshold value, timestamp, and a human-readable recommendation.
2. THE Alert_System SHALL classify Alerts by Severity according to the following configurable two-threshold model: IF a reading value strictly exceeds the Critical threshold, THEN the Alert Severity is Critical; IF a reading value strictly exceeds the Warning threshold but does not exceed the Critical threshold, THEN the Alert Severity is Warning; IF a reading value is at or below the Warning threshold after a previous Warning or Critical Alert, THEN the Alert Severity is Info. Readings that remain within normal range after an Info-level recovery produce no further Alert.
3. IF a reading value falls exactly on the boundary between the Warning and Critical thresholds, THEN THE Alert_System SHALL classify the Alert as Warning.
4. THE Alerts_View SHALL display the full Alert history in reverse chronological order with all severity levels visible by default.
5. THE Alerts_View SHALL display each Alert with its Severity visually distinguished using the Theme_Palette Warning color token for Warning Alerts, the Critical color token for Critical Alerts, and the Info color token for Info Alerts.
6. THE Alerts_View SHALL allow the user to filter the displayed history by Severity.
7. IF no Alerts have been generated in the current session, THEN THE Alerts_View SHALL display a message confirming that no alerts are recorded.
8. THE Alert_System SHALL retain Alerts in memory for the duration of the browser session.
9. THE Alert_System SHALL generate exactly one Alert per threshold-crossing event; no additional Alerts SHALL be generated while a reading remains above the same threshold without first returning below it.

---

### Requirement 5: AirSense Assistant (Chatbot Interface — Visual Demo)

**User Story:** As a user, I want a conversational assistant interface that previews the future AI-powered chatbot, so that I can understand the planned interaction model without requiring a live AI backend.

#### Acceptance Criteria

1. THE Chatbot_Interface SHALL display a conversation history panel showing messages in chronological order, with user messages visually distinguished from assistant messages.
2. WHEN the user submits a text message, THE Chatbot_Interface SHALL display a processing indicator within 200 milliseconds and then display the selected predefined response between 1 and 3 seconds after submission.
3. THE Chatbot_Interface SHALL include at least five predefined response templates, each addressing one or more of the following topics: air quality index, temperature, humidity, and sensor operation status.
4. WHEN the user submits a message containing a keyword that matches one or more predefined response templates, THE Chatbot_Interface SHALL display the predefined response whose template keywords most closely match the submitted text.
5. IF the user submits a message containing no keywords that match any predefined response template, THEN THE Chatbot_Interface SHALL display a fallback response indicating the assistant did not recognize the query and suggesting the user ask about air quality, temperature, humidity, or sensor status.
6. WHILE a valid sensor reading exists that is no older than 5 minutes, THE Chatbot_Interface SHALL display the most recent values for air quality index, temperature, and humidity alongside the conversation panel.
7. IF no sensor reading is available or the most recent reading is older than 5 minutes, THEN THE Chatbot_Interface SHALL display a placeholder message alongside the conversation panel indicating that sensor data is currently unavailable.
8. THE Chatbot_Interface SHALL display a persistent label visible at all times stating that the assistant is a demo and does not use live AI processing.
9. THE Chatbot_Interface SHALL retain the full conversation history for the duration of the browser session, with no maximum message limit imposed by the interface.

---

### Requirement 6: Knowledge Center

**User Story:** As a teacher or student, I want access to reference documentation about environmental quality concepts and sensor specifications, so that I can understand the data the platform presents.

#### Acceptance Criteria

1. THE Knowledge_Center SHALL contain a section documenting the MQ-135 sensor: operating principles, measured gases, limitations, and the reason raw analog values are used instead of precise concentrations.
2. THE Knowledge_Center SHALL contain a section documenting the DHT11 sensor: measured quantities, accuracy specifications (±2 °C for temperature, ±5% RH for humidity), operating conditions, and the meaning of an unavailable reading.
3. THE Knowledge_Center SHALL contain a section explaining air quality concepts: indoor pollutants, ventilation importance, and health effects of poor air quality.
4. THE Knowledge_Center SHALL contain a section on classroom ventilation: recommendations, indicators of poor ventilation, and corrective actions.
5. THE Knowledge_Center SHALL provide a navigable table of contents that allows the user to reach any section within no more than 2 interactions from the top of the page.
6. THE Knowledge_Center SHALL present content in a structured format where each paragraph contains no more than 100 words and each section includes at least one visual aid (icon or illustration).
7. WHERE a future RAG integration is planned, THE Knowledge_Center SHALL organize each section as a discrete, self-contained unit with a unique title and a plain-text body free of navigation chrome, to facilitate future ingestion into a vector database; this is a forward-looking structural constraint and SHALL NOT block the current release.

---

### Requirement 7: About AirSense View

**User Story:** As a visitor, I want to learn about the AirSense project, its objectives, and its hardware components, so that I can understand the purpose and scope of the platform.

#### Acceptance Criteria

1. THE About_View SHALL contain a section that names AirSense, identifies classrooms as its target environment, and includes at least one sentence explicitly referencing ODS 3 and at least one sentence explicitly referencing ODS 11.
2. THE About_View SHALL contain a section that lists each of the following hardware components and includes at least one descriptive sentence per component: Arduino UNO R3, MQ-135 sensor, DHT11 sensor, LCD screen, LED indicators, and buzzer.
3. THE About_View SHALL contain a section that describes at least three planned future stages of the platform, each with a named stage (e.g., backend integration, cloud deployment, AI assistant capabilities) and a brief description of what that stage will enable.
4. THE About_View SHALL display a persistent notice, requiring no user interaction to become visible, stating that the data source is configurable and defaults to simulated readings, and describing at least one capability that real hardware integration enables.

---

### Requirement 8: Navigation and Application Shell

**User Story:** As a user, I want consistent navigation between all sections of the platform, so that I can move freely through the SPA without confusion.

#### Acceptance Criteria

1. THE SPA SHALL provide a persistent navigation component that allows the user to reach each of the six views (Dashboard, Analysis, Alerts, Assistant, Knowledge Center, About) from any other view, with the currently active view visually distinguished from the others.
2. WHEN the user navigates to a view, THE SPA SHALL update the browser URL to reflect the active route without triggering a full page reload.
3. IF the user accesses an undefined route, THEN THE SPA SHALL display a message indicating the route was not found and SHALL provide a link to the Dashboard.
4. THE SPA SHALL be responsive and SHALL render all views on viewport widths from 320px to 1920px without content overflow, clipping, or broken layout.
5. WHEN the viewport width is less than 768px, THE SPA SHALL display the navigation component in a compact or collapsed form that does not obscure primary content.
6. THE SPA SHALL apply the Theme_Palette across all views for all color and typography elements.
7. THE SPA SHALL use Lucide Icons for all iconographic elements within the application interface.

---

### Requirement 9: Service Layer and Decoupled Architecture

**User Story:** As a developer, I want a service layer that abstracts data access from UI components, so that I can replace the simulated data source with a real REST API without modifying visual components.

#### Acceptance Criteria

1. THE Service_Layer SHALL expose typed interfaces for all data entities covering the following operations: read and subscribe to sensor readings, read Alerts, and both submit and receive conversation messages.
2. THE Service_Layer SHALL be the sole module that the UI components call to obtain sensor readings and Alerts; UI components SHALL NOT access the Simulated_Data_Module directly.
3. WHEN the Service_Layer is replaced with a REST API client that implements the same typed interfaces, THE UI component source files SHALL require no changes to their logic, templates, or imports.
4. WHEN the Service_Layer encounters an error retrieving data, THE Service_Layer SHALL surface a structured error response to the calling UI component; unhandled exceptions SHALL NOT propagate to the UI layer.
5. THE Service_Layer SHALL contain no credentials, API keys, or environment-specific configuration values.
6. THE SPA SHALL contain no hardcoded references to specific backend technologies (Flask, FastAPI, SQLite, DynamoDB, IoT Core, Bedrock).

---

### Requirement 10: Visual Design and Accessibility

**User Story:** As a user, I want an interface that is visually clear, aesthetically consistent with its environmental theme, and accessible, so that I can use the platform comfortably across devices and contexts.

#### Acceptance Criteria

1. THE SPA SHALL apply the Theme_Palette as defined in the Glossary to all UI elements; all styling SHALL derive from the Theme_Palette color tokens and the typographic roles defined in the Glossary.
2. THE SPA SHALL use a typographic hierarchy with exactly three roles per view: heading, body, and label, with one distinct font size assigned to each role.
3. WHEN an Alert of Severity Warning is displayed, THE SPA SHALL render it using the Warning color token; WHEN an Alert of Severity Critical is displayed, THE SPA SHALL render it using the Critical color token.
4. THE SPA SHALL provide sufficient color contrast for all text elements: a minimum contrast ratio of 4.5:1 for text below 18pt regular or 14pt bold, and a minimum contrast ratio of 3:1 for text at or above those thresholds, as defined by WCAG 2.1 AA.
5. THE SPA SHALL use custom CSS consistent with the Nature / Environmental Technology aesthetic without relying on a third-party CSS framework.
6. WHEN an interactive element receives keyboard focus, THE SPA SHALL display a visible focus indicator with a contrast ratio of at least 3:1 against adjacent colors as defined by WCAG 2.1 AA SC 1.4.11.

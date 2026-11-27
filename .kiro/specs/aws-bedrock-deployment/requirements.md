# Requirements Document

## Introduction

This document specifies the requirements for migrating AirSense from a local architecture to AWS. The migration preserves the existing React frontend, local simulation mode, and all EARS/INCOSE conventions established for the project, while adding: a local Python gateway publishing sensor readings to AWS IoT Core; Lambda-based processing and DynamoDB storage; API Gateway endpoints; Amazon S3 + CloudFront hosting for the frontend; and an Amazon Bedrock-powered chatbot integrated into the existing Assistant view. The MQ-135 sensor continues to be reported as a raw ADC analog index (0–1023) at every layer. No ppm, CO₂, or AQI values are introduced.

---

## Glossary

- **Gateway**: Local Python process that reads Arduino serial output and publishes readings to AWS IoT Core via MQTT over TLS.
- **IoT_Core**: AWS IoT Core service that receives MQTT messages from the Gateway and routes them to downstream processing.
- **IoT_Rule**: AWS IoT Core Rule that filters and forwards MQTT messages from a topic to a Lambda function.
- **Ingest_Lambda**: AWS Lambda function that receives, validates, normalises, and persists sensor readings arriving from IoT_Rule.
- **Query_Lambda**: AWS Lambda function that handles read operations: last reading, history by interval, statistics, device status, and CSV export.
- **Bedrock_Lambda**: AWS Lambda function that handles chatbot interactions: receives user questions, calls Amazon Bedrock with tool definitions, executes tool calls against Query_Lambda, and returns answers.
- **DynamoDB_Table**: Amazon DynamoDB table that stores all validated sensor readings partitioned by device.
- **API_Gateway**: Amazon API Gateway (HTTP API) that exposes REST endpoints to the frontend and chatbot.
- **CloudFront**: Amazon CloudFront distribution that serves the React SPA over HTTPS from the S3 bucket.
- **S3_Bucket**: Amazon S3 bucket storing the compiled React frontend assets.
- **Remote_SensorService**: Frontend Service Layer implementation that replaces the WebSocket adapter when `VITE_SENSOR_SOURCE=remote` is set, consuming API_Gateway endpoints.
- **Bedrock_Model**: The Amazon Bedrock foundation model selected for the chatbot (to be determined by regional availability, quality, latency, and cost evaluation at deploy time).
- **IAM_Role**: AWS IAM role with least-privilege policies attached to each Lambda function and to the IoT_Rule.
- **Secret**: AWS Secrets Manager secret or SSM Parameter Store secure string holding credentials and API keys.
- **SensorReading**: The canonical data shape `{ device_id, mq135_adc, temperature_c, humidity_pct, measured_at, source, ingest_key }` as defined in the existing backend schema. `mq135_adc` is a raw ADC integer (0–1023) — NOT CO₂ concentration, NOT AQI.
- **Device_ID**: String identifier for a physical AirSense device.
- **Ingest_Key**: Backend-generated UUID that uniquely identifies each reading for idempotent writes.
- **Tool_Function**: A callable function definition exposed to the Bedrock_Model so it can retrieve real AirSense data without direct DynamoDB access.

---

## Requirements

### Requirement 1: Local Gateway — Serial Reading and MQTT Publishing

**User Story:** As a school administrator, I want sensor readings to be automatically uploaded to the cloud whenever the Arduino is connected, so that I can monitor the classroom remotely without keeping a browser open.

#### Acceptance Criteria

1. WHEN the Gateway starts, THE Gateway SHALL open the serial port specified by the `ARDUINO_PORT` environment variable and begin reading JSON Lines messages from the Arduino.
2. WHEN a JSON Lines message is received from the serial port, THE Gateway SHALL validate that the message contains a numeric `mq135_adc` field in the range 0–1023 before forwarding it.
3. IF a received JSON Lines message is missing required fields or contains values outside the valid range, THEN THE Gateway SHALL log the error with the raw message text and discard the message without publishing.
4. WHEN a valid SensorReading is produced, THE Gateway SHALL publish it to the AWS IoT Core MQTT topic `airsense/{device_id}/readings` within 2 seconds of receipt from the serial port.
5. THE Gateway SHALL authenticate to AWS IoT Core using an X.509 client certificate and private key loaded from paths specified in environment variables, over a TLS 1.2 or higher connection.
6. WHEN the MQTT connection to IoT_Core is lost, THE Gateway SHALL attempt reconnection using exponential backoff with a maximum interval of 60 seconds, without blocking serial reading.
7. IF the MQTT publish queue exceeds 100 pending messages, THEN THE Gateway SHALL log a warning and discard the oldest pending message to prevent unbounded memory growth.
8. THE Gateway SHALL run as a standalone process independent of the frontend, logging all publish successes and failures to stdout in a structured format.
9. WHILE the MQTT connection is unavailable, THE Gateway SHALL continue reading and buffering up to 100 messages from the serial port and attempt to publish them when the connection is restored.
10. THE Gateway SHALL never transmit AWS credentials, certificate contents, or private key material to stdout or any log output.

---

### Requirement 2: AWS IoT Core — Device Registration and Message Routing

**User Story:** As a system operator, I want AWS IoT Core to authenticate and route only messages from registered AirSense devices, so that unauthorised sources cannot inject readings into the pipeline.

#### Acceptance Criteria

1. THE IoT_Core SHALL have one registered IoT Thing per physical AirSense device, with a unique X.509 certificate attached.
2. THE IoT_Core SHALL enforce an IoT Policy that permits the Gateway to publish only to topics matching the pattern `airsense/{device_id}/readings` where `device_id` matches the certificate's Common Name.
3. WHEN a valid MQTT message arrives on `airsense/+/readings`, THE IoT_Rule SHALL invoke Ingest_Lambda with the message payload and the originating topic.
4. IF a message payload cannot be parsed as JSON by the IoT_Rule, THEN THE IoT_Rule SHALL route the message to a dedicated error topic `airsense/errors/invalid` and NOT invoke Ingest_Lambda.
5. THE IoT_Core SHALL be configured in the same AWS region as DynamoDB_Table, Ingest_Lambda, and API_Gateway to minimise cross-region latency.

---

### Requirement 3: Ingest Lambda — Validation, Normalisation, and Persistence

**User Story:** As a system operator, I want every valid reading to be stored durably and immediately in the cloud, so that no measurement is lost even if the frontend is offline.

#### Acceptance Criteria

1. WHEN Ingest_Lambda is invoked by IoT_Rule, THE Ingest_Lambda SHALL validate that the payload contains `mq135_adc` as a non-negative integer in the range 0–1023.
2. WHEN the payload contains `temperature_c` or `humidity_pct` fields with `null` values, THE Ingest_Lambda SHALL preserve those null values in DynamoDB_Table without substitution.
3. WHEN the payload does not include a `device_id`, THE Ingest_Lambda SHALL assign the value of the `DEFAULT_DEVICE_ID` environment variable.
4. THE Ingest_Lambda SHALL generate a unique `ingest_key` (UUID v4) per invocation and use it as the DynamoDB condition expression to prevent duplicate writes on retry.
5. IF a DynamoDB write fails due to a transient error, THEN THE Ingest_Lambda SHALL retry with exponential backoff up to 3 times before returning an error response.
6. IF the `ingest_key` already exists in DynamoDB_Table, THEN THE Ingest_Lambda SHALL treat the write as a no-op and return a success response (idempotent behaviour).
7. THE Ingest_Lambda SHALL attach a `source` field with value `"physical"` to all readings processed through IoT_Core, keeping them distinct from simulated readings.
8. THE Ingest_Lambda SHALL never interpret, convert, or annotate `mq135_adc` values as ppm, CO₂ concentration, or AQI.
9. WHEN Ingest_Lambda completes a successful write, THE Ingest_Lambda SHALL emit a structured CloudWatch log entry containing `device_id`, `ingest_key`, and `measured_at`.
10. IF the payload fails validation, THEN THE Ingest_Lambda SHALL log the rejection reason and return a 400 error response without writing to DynamoDB_Table.

---

### Requirement 4: DynamoDB Table — Storage Schema and Query Support

**User Story:** As a school administrator, I want to query historical readings by device and time interval, so that I can review trends from any day without installing software.

#### Acceptance Criteria

1. THE DynamoDB_Table SHALL use `device_id` (String) as the partition key and `measured_at` (String, ISO 8601 UTC) as the sort key to enable efficient range queries per device.
2. THE DynamoDB_Table SHALL store the fields `mq135_adc` (Number), `temperature_c` (Number or null), `humidity_pct` (Number or null), `source` (String), `ingest_key` (String), and `received_at` (String, ISO 8601 UTC) for each reading.
3. THE DynamoDB_Table SHALL enforce a unique constraint on `ingest_key` via a Global Secondary Index to support idempotency checks by Ingest_Lambda.
4. THE DynamoDB_Table SHALL retain all valid readings indefinitely with no TTL or automatic expiration policy applied.
5. WHEN Query_Lambda performs a history query with a `start` and `end` time, THE DynamoDB_Table SHALL support returning results in ascending `measured_at` order using a KeyConditionExpression on the sort key.
6. THE DynamoDB_Table SHALL have Point-in-Time Recovery (PITR) enabled to allow restoration to any point within the 35-day retention window.
7. THE DynamoDB_Table SHALL be provisioned in On-Demand billing mode to avoid over-provisioning for the low-frequency classroom usage pattern.

---

### Requirement 5: Query Lambda — Read Operations and Pagination

**User Story:** As a teacher using the dashboard, I want to retrieve the latest reading and historical data from the cloud, so that the dashboard shows real measurements when I open it remotely.

#### Acceptance Criteria

1. WHEN Query_Lambda is invoked with action `get_latest`, THE Query_Lambda SHALL return the most recent SensorReading for the specified `device_id` as a single JSON object.
2. WHEN Query_Lambda is invoked with action `get_history`, THE Query_Lambda SHALL return a paginated list of SensorReadings for the specified `device_id` within the given `start` and `end` ISO 8601 timestamps, with a default page size of 100 and a maximum page size of 500.
3. WHEN Query_Lambda is invoked with action `get_stats`, THE Query_Lambda SHALL return `avg`, `min`, `max`, and `count` for `mq135_adc`, `temperature_c`, and `humidity_pct` over the requested interval, excluding null values from numeric calculations.
4. WHEN Query_Lambda is invoked with action `get_device_status`, THE Query_Lambda SHALL return the `device_id`, the timestamp of the most recent reading, and a boolean `online` field set to `true` if a reading was received within the last 5 minutes.
5. WHEN Query_Lambda is invoked with action `export_csv`, THE Query_Lambda SHALL return a UTF-8 CSV string with one row per reading and a header row containing `device_id,mq135_adc,temperature_c,humidity_pct,measured_at,source`.
6. IF no readings exist for the requested `device_id` and time interval, THEN THE Query_Lambda SHALL return an empty `items` array and `total` of 0 rather than an error.
7. THE Query_Lambda SHALL never label `mq135_adc` values as ppm, CO₂, or AQI in any response field or response metadata.

---

### Requirement 6: API Gateway — Endpoint Definitions

**User Story:** As a frontend developer, I want a stable REST API over HTTPS, so that the React frontend and chatbot can retrieve sensor data without maintaining persistent connections.

#### Acceptance Criteria

1. THE API_Gateway SHALL expose the following HTTP endpoints: `GET /readings/latest`, `GET /readings/history`, `GET /readings/stats`, `GET /readings/status`, `GET /readings/export`, and `POST /chat`.
2. WHEN a request arrives at any endpoint, THE API_Gateway SHALL validate that the `Content-Type` header is `application/json` for POST requests before forwarding to Lambda.
3. THE API_Gateway SHALL enforce a maximum request body size of 32 KB for the `POST /chat` endpoint.
4. THE API_Gateway SHALL return a `429 Too Many Requests` response when a single client IP exceeds 60 requests per minute across all endpoints.
5. THE API_Gateway SHALL include `Access-Control-Allow-Origin` headers restricted to the CloudFront distribution domain and `localhost` origins for local development.
6. THE API_Gateway SHALL enforce HTTPS-only access; requests over plain HTTP SHALL be rejected with a 301 redirect.
7. IF a Lambda integration returns an unhandled error, THEN THE API_Gateway SHALL return a `502 Bad Gateway` response with a generic error message that does not expose internal Lambda error details.

---

### Requirement 7: Frontend Remote Data Service

**User Story:** As a frontend developer, I want to swap in a remote data source without touching views or contexts, so that the existing SensorService contract is preserved and simulated mode continues to work.

#### Acceptance Criteria

1. THE Remote_SensorService SHALL implement the same `SensorService` interface as the existing simulated and WebSocket adapters, returning `ServiceResult<SensorReading>` from all methods.
2. WHEN `VITE_SENSOR_SOURCE` is set to `remote`, THE Remote_SensorService SHALL poll `GET /readings/latest` on API_Gateway at a configurable interval defaulting to 5 seconds.
3. WHEN `VITE_SENSOR_SOURCE` is set to `simulated` or `websocket`, THE Remote_SensorService SHALL NOT be instantiated and simulated/WebSocket mode SHALL function identically to the current implementation.
4. IF the API_Gateway request fails or returns a non-2xx status, THEN THE Remote_SensorService SHALL deliver a `SUBSCRIPTION_TICK_ERROR` result to the subscriber callback without crashing the subscription.
5. WHEN the Remote_SensorService subscription is unsubscribed, THE Remote_SensorService SHALL cancel all pending poll timers to prevent memory leaks.
6. THE Remote_SensorService SHALL map `mq135_adc` from the API response to the `mq135` field in `SensorReading` without any unit conversion.
7. WHEN `temperature_c` or `humidity_pct` are null in the API response, THE Remote_SensorService SHALL preserve null values in the `SensorReading` output and SHALL NOT substitute zero or any default value.

---

### Requirement 8: Frontend Hosting — S3 and CloudFront

**User Story:** As a school administrator, I want to access the AirSense dashboard from any browser without installing software, so that I can monitor the classroom from any device.

#### Acceptance Criteria

1. THE S3_Bucket SHALL store the compiled React frontend assets with public access blocked at the bucket level; access SHALL be granted exclusively through an Origin Access Control attached to CloudFront.
2. THE CloudFront SHALL serve all assets over HTTPS using TLS 1.2 or higher, with HTTP requests redirected to HTTPS.
3. WHEN a request arrives at CloudFront for a path that does not match a static file (e.g., `/analysis`, `/alerts`), THE CloudFront SHALL return the `index.html` file with a 200 status to support SPA client-side routing.
4. THE CloudFront SHALL set `Cache-Control: no-cache` for `index.html` and allow caching of versioned static assets (`*.js`, `*.css`) for up to 1 year.
5. WHEN a new frontend build is deployed to S3_Bucket, THE deployment process SHALL create a CloudFront invalidation for `/*` to clear stale cached assets.
6. THE S3_Bucket SHALL have versioning enabled so that a previous build can be restored in the event of a defective deployment.

---

### Requirement 9: Bedrock Chatbot — Bedrock Lambda and Tool Functions

**User Story:** As a teacher, I want to ask questions about current and historical classroom conditions in natural language and receive accurate answers in Spanish, so that I can understand the sensor data without interpreting raw numbers.

#### Acceptance Criteria

1. WHEN the `POST /chat` endpoint receives a user message, THE Bedrock_Lambda SHALL forward the message to Bedrock_Model with a system prompt written in Spanish that instructs the model to: respond in Spanish, distinguish measured facts from general explanations, and never invent sensor readings.
2. THE Bedrock_Lambda SHALL expose the following Tool_Functions to Bedrock_Model: `get_latest_reading`, `get_reading_history`, `get_statistics`, and `get_device_status`; each Tool_Function SHALL invoke Query_Lambda and return the result to the model.
3. WHEN Bedrock_Model invokes a Tool_Function, THE Bedrock_Lambda SHALL execute the corresponding Query_Lambda call and return the raw result to the model without modification.
4. THE Bedrock_Lambda SHALL instruct Bedrock_Model in the system prompt to never attribute ppm, CO₂ concentration, or AQI values to the `mq135_adc` field, and to describe it only as a raw ADC analog index in the range 0–1023.
5. WHEN sensor data is unavailable or null, THE Bedrock_Lambda SHALL instruct Bedrock_Model to inform the user that the data is not available rather than generating a plausible value.
6. THE Bedrock_Lambda SHALL refuse requests that ask for medical recommendations or health diagnoses by returning a fixed disclaimer message in Spanish without invoking Bedrock_Model.
7. IF Bedrock_Model returns a response that contains the words "ppm", "CO₂", or "AQI" attributed to the sensor value, THEN THE Bedrock_Lambda SHALL replace the response with a fixed error message in Spanish stating that the system cannot provide that information.
8. THE Bedrock_Lambda SHALL access Bedrock_Model using an IAM_Role with an IAM policy that grants `bedrock:InvokeModel` for the selected model ARN only; no other Bedrock permissions SHALL be granted.
9. WHEN Bedrock_Model selection is performed, THE Bedrock_Lambda SHALL be configured with the ARN of a model available in the deployment region, chosen after evaluating Claude 3 Haiku, Claude 3 Sonnet, Amazon Nova Micro, and Amazon Nova Lite on response quality in Spanish, latency under 3 seconds, regional availability, and cost per 1 000 input tokens.
10. THE Bedrock_Lambda SHALL enforce a maximum conversational history of 10 turns per session to bound token usage; older turns SHALL be evicted from the context window before the model is invoked.

---

### Requirement 10: Chatbot Frontend Integration

**User Story:** As a teacher using the Assistant view, I want the chatbot to answer questions about real sensor data when the remote source is active, so that I receive accurate information rather than keyword-matched templates.

#### Acceptance Criteria

1. WHEN `VITE_SENSOR_SOURCE` is set to `remote`, THE AssistantView SHALL send user messages to `POST /chat` on API_Gateway instead of the local keyword-matching engine.
2. WHEN `VITE_SENSOR_SOURCE` is set to `simulated` or `websocket`, THE AssistantView SHALL continue using the existing keyword-matching ChatService without modification.
3. WHILE a chat request is in flight, THE AssistantView SHALL display a loading indicator and disable the message input field to prevent duplicate submissions.
4. IF the `POST /chat` request fails, THEN THE AssistantView SHALL display an error message in Spanish and re-enable the message input field without clearing the conversation history.
5. THE AssistantView SHALL display all chatbot responses in Spanish and SHALL NOT show the raw JSON payload returned by Bedrock_Lambda.
6. WHEN the remote chatbot is active, THE AssistantView SHALL remove the "Demo — not connected to AI" notice and replace it with an indicator showing the name of the active model.

---

### Requirement 11: Security and IAM

**User Story:** As a system operator, I want all AWS components to follow the principle of least privilege, so that a compromised component cannot access resources outside its scope.

#### Acceptance Criteria

1. THE IAM_Role for Ingest_Lambda SHALL grant `dynamodb:PutItem` on DynamoDB_Table only, and `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on the Lambda log group only.
2. THE IAM_Role for Query_Lambda SHALL grant `dynamodb:GetItem`, `dynamodb:Query`, and `dynamodb:Scan` on DynamoDB_Table only.
3. THE IAM_Role for Bedrock_Lambda SHALL grant `bedrock:InvokeModel` for the selected model ARN only, and `lambda:InvokeFunction` on Query_Lambda only.
4. THE IoT_Rule IAM_Role SHALL grant `lambda:InvokeFunction` on Ingest_Lambda only.
5. THE S3_Bucket policy SHALL deny all s3:GetObject requests that do not originate from the CloudFront Origin Access Control.
6. THE API_Gateway SHALL not expose any AWS account identifiers, Lambda ARNs, or DynamoDB table names in error responses.
7. ALL Lambda functions SHALL load secrets (certificate paths, Bedrock model ARN, DynamoDB table name) from environment variables or AWS SSM Parameter Store; no secret or key SHALL be hardcoded in function source code.
8. THE Gateway process SHALL load the IoT Core endpoint, certificate paths, and private key path from environment variables only; no credentials SHALL be written to log output.
9. WHEN a `POST /chat` request body exceeds 32 KB, THE API_Gateway SHALL reject the request with a 413 status before invoking Bedrock_Lambda.
10. THE API_Gateway SHALL require an API key on the `POST /chat` endpoint to prevent unauthenticated abuse; the key SHALL be stored as a Secret and injected into the frontend via an environment variable at build time.

---

### Requirement 12: Observability and Alerting

**User Story:** As a system operator, I want to receive alerts when the Gateway disconnects or Lambda functions error, so that I can detect and resolve issues before they affect teachers.

#### Acceptance Criteria

1. THE Ingest_Lambda SHALL emit a CloudWatch custom metric `IngestErrors` in the `AirSense/IoT` namespace each time a validation failure or DynamoDB write error occurs.
2. THE Bedrock_Lambda SHALL emit a CloudWatch custom metric `ChatErrors` in the `AirSense/Chat` namespace each time the Bedrock_Model invocation fails or returns a non-2xx status.
3. WHEN the `IngestErrors` metric exceeds 5 errors in a 5-minute window, THE CloudWatch Alarm SHALL publish a notification to an SNS topic with a human-readable message identifying the failing Lambda and the error count.
4. WHEN no reading has been stored in DynamoDB_Table for a configured device within 10 minutes during expected operating hours, THE CloudWatch Alarm SHALL publish a notification indicating device disconnection.
5. ALL Lambda function logs SHALL be retained in CloudWatch Logs for a minimum of 30 days.
6. THE API_Gateway SHALL have CloudWatch access logging enabled, recording `requestId`, `sourceIp`, `httpMethod`, `path`, `status`, and `responseLatency` for every request.

---

### Requirement 13: Cost Controls

**User Story:** As a school administrator on a limited budget, I want to understand and control AWS costs, so that the project remains affordable for educational use.

#### Acceptance Criteria

1. THE deployment documentation SHALL include indicative monthly cost estimates for all eight AWS services used: AWS IoT Core, AWS Lambda, Amazon DynamoDB, Amazon API Gateway, Amazon Bedrock, Amazon S3, Amazon CloudFront, and Amazon CloudWatch, based on a baseline of 1 440 readings per day (one per minute) and 50 chat interactions per day.
2. THE deployment documentation SHALL identify which services incur costs during idle periods (no readings published, no chat interactions) and propose a cost control measure for each.
3. WHEN the cumulative monthly AWS bill exceeds a configurable threshold (default USD 10), THE AWS Budget SHALL publish an alert to the operator email address.
4. THE DynamoDB_Table SHALL use On-Demand billing mode so that no capacity reservation costs are incurred during periods of zero traffic.
5. THE deployment documentation SHALL recommend disabling or deleting non-essential CloudWatch detailed monitoring for services where standard monitoring is sufficient for the classroom use case.

import * as path from 'path';

export const AWS_ACCOUNT = '079153876285';
export const AWS_REGION = 'us-east-1';
export const ENVIRONMENT = { account: AWS_ACCOUNT, region: AWS_REGION };

export const DEVICE_THING_NAME = 'airsense-uno-01';
export const MEASUREMENT_TOPIC = `airsense/measurements/${DEVICE_THING_NAME}`;
export const MEASUREMENT_TOPIC_FILTER = 'airsense/measurements/+';

export const READINGS_TABLE_NAME = 'airsense_readings';
export const READINGS_GSI_NAME = 'gsi1';
export const INGEST_FUNCTION_NAME = 'airsense-ingest';
export const API_FUNCTION_NAME = 'airsense-api-read';
export const CHAT_FUNCTION_NAME = 'airsense-chat';
export const IOT_RULE_NAME = 'airsense_measurement_rule';
export const CORS_ALLOWED_ORIGINS = [
  'http://localhost',
  'https://localhost',
  'http://localhost:5173',
  'https://localhost:5173',
  'http://localhost:8001',
  'https://localhost:8001',
];

export const BEDROCK_INFERENCE_PROFILE_ID = 'us.anthropic.claude-haiku-4-5-20251001-v1:0';
export const BEDROCK_INFERENCE_PROFILE_ARN = `arn:aws:bedrock:${AWS_REGION}:${AWS_ACCOUNT}:inference-profile/${BEDROCK_INFERENCE_PROFILE_ID}`;
export const BEDROCK_FOUNDATION_MODEL_ID = 'anthropic.claude-haiku-4-5-20251001-v1:0';
export const BEDROCK_FOUNDATION_MODEL_ARN = `arn:aws:bedrock:*::foundation-model/${BEDROCK_FOUNDATION_MODEL_ID}`;

export const CERTIFICATE_DIRECTORY = path.join(__dirname, '..', 'certs');
export const CERTIFICATE_SIGNING_REQUEST_PATH = path.join(CERTIFICATE_DIRECTORY, `${DEVICE_THING_NAME}.csr`);

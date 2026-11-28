import { App } from 'aws-cdk-lib';
import { AirsenseApiStack } from '../lib/api-stack';
import { AirsenseDynamoDbStack } from '../lib/dynamodb-stack';
import { AirsenseIamStack } from '../lib/iam-stack';
import { AirsenseIngestStack } from '../lib/ingest-stack';
import { AirsenseIotStack } from '../lib/iot-stack';
import { AirsenseFrontendStack } from '../lib/frontend-stack';
import { CORS_ALLOWED_ORIGINS } from '../lib/config';

const app = new App();

const dynamoDbStack = new AirsenseDynamoDbStack(app, 'AirsenseDynamoDbStack');
const iamStack = new AirsenseIamStack(app, 'AirsenseIamStack', {
  readingsTable: dynamoDbStack.readingsTable,
});
new AirsenseIngestStack(app, 'AirsenseIngestStack', {
  ingestRole: iamStack.ingestRole,
});
const frontendStack = new AirsenseFrontendStack(app, 'AirsenseFrontendStack');
new AirsenseApiStack(app, 'AirsenseApiStack', {
  queryRole: iamStack.apiReadRole,
  chatRole: iamStack.chatbotRole,
  allowedOrigins: [
    ...CORS_ALLOWED_ORIGINS,
    `https://${frontendStack.distribution.distributionDomainName}`,
  ],
});
new AirsenseIotStack(app, 'AirsenseIotStack');

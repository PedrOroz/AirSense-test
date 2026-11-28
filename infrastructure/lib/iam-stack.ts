import { Stack, StackProps } from 'aws-cdk-lib';
import { aws_dynamodb as dynamodb, aws_iam as iam } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import {
  API_FUNCTION_NAME,
  AWS_ACCOUNT,
  AWS_REGION,
  BEDROCK_FOUNDATION_MODEL_ARN,
  BEDROCK_INFERENCE_PROFILE_ARN,
  ENVIRONMENT,
} from './config';

export interface AirsenseIamStackProps extends StackProps {
  readingsTable: dynamodb.ITable;
}

export class AirsenseIamStack extends Stack {
  public readonly ingestRole: iam.Role;
  public readonly apiReadRole: iam.Role;
  public readonly chatbotRole: iam.Role;

  constructor(scope: Construct, id: string, props: AirsenseIamStackProps) {
    super(scope, id, { ...props, env: { ...ENVIRONMENT } });

    const lambdaBasicExecution = iam.ManagedPolicy.fromAwsManagedPolicyName(
      'service-role/AWSLambdaBasicExecutionRole',
    );
    const tableResources = [props.readingsTable.tableArn, `${props.readingsTable.tableArn}/index/*`];

    this.ingestRole = new iam.Role(this, 'IngestRole', {
      roleName: 'airsense-ingest-role',
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [lambdaBasicExecution],
      description: 'Execution role for AirSense measurement ingestion Lambda',
    });
    this.ingestRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        sid: 'WriteReadings',
        effect: iam.Effect.ALLOW,
        actions: ['dynamodb:PutItem', 'dynamodb:BatchWriteItem', 'dynamodb:UpdateItem', 'dynamodb:DescribeTable'],
        resources: tableResources,
      }),
    );

    this.apiReadRole = new iam.Role(this, 'ApiReadRole', {
      roleName: 'airsense-api-read-role',
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [lambdaBasicExecution],
      description: 'Execution role for AirSense read API Lambda',
    });
    this.apiReadRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        sid: 'ReadReadings',
        effect: iam.Effect.ALLOW,
        actions: [
          'dynamodb:GetItem',
          'dynamodb:BatchGetItem',
          'dynamodb:Query',
          'dynamodb:Scan',
          'dynamodb:DescribeTable',
        ],
        resources: tableResources,
      }),
    );

    this.chatbotRole = new iam.Role(this, 'ChatbotRole', {
      roleName: 'airsense-chatbot-role',
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [lambdaBasicExecution],
      description: 'Execution role for AirSense chatbot Lambda',
    });
    this.chatbotRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        sid: 'InvokeClaudeHaiku45',
        effect: iam.Effect.ALLOW,
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [BEDROCK_INFERENCE_PROFILE_ARN, BEDROCK_FOUNDATION_MODEL_ARN],
      }),
    );
    this.chatbotRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        sid: 'InvokeQueryApi',
        effect: iam.Effect.ALLOW,
        actions: ['lambda:InvokeFunction'],
        resources: [
          `arn:aws:lambda:${AWS_REGION}:${AWS_ACCOUNT}:function:${API_FUNCTION_NAME}`,
        ],
      }),
    );
  }
}

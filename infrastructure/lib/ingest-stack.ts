import * as path from 'path';
import { Duration, CfnOutput, Stack, StackProps, aws_iam as iam, aws_lambda as lambda } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import {
  DEVICE_THING_NAME,
  ENVIRONMENT,
  INGEST_FUNCTION_NAME,
  IOT_RULE_NAME,
  READINGS_TABLE_NAME,
} from './config';

export interface AirsenseIngestStackProps extends StackProps {
  ingestRole: iam.IRole;
}

export class AirsenseIngestStack extends Stack {
  constructor(scope: Construct, id: string, props: AirsenseIngestStackProps) {
    super(scope, id, { ...props, env: { ...ENVIRONMENT } });

    const ingestFunction = new lambda.Function(this, 'IngestFunction', {
      functionName: INGEST_FUNCTION_NAME,
      runtime: lambda.Runtime.PYTHON_3_13,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'ingest')),
      role: props.ingestRole,
      timeout: Duration.seconds(30),
      memorySize: 256,
      environment: {
        READINGS_TABLE_NAME,
        DEFAULT_DEVICE_ID: DEVICE_THING_NAME,
        LOG_LEVEL: 'INFO',
      },
      description: 'Validates IoT Core messages and writes AirSense readings to DynamoDB',
    });

    ingestFunction.addPermission('AllowIoTRuleInvoke', {
      principal: new iam.ServicePrincipal('iot.amazonaws.com'),
      action: 'lambda:InvokeFunction',
      sourceArn: Stack.of(this).formatArn({
        service: 'iot',
        resource: 'rule',
        resourceName: IOT_RULE_NAME,
      }),
    });

    new CfnOutput(this, 'IngestFunctionNameOutput', {
      value: ingestFunction.functionName,
    });
    new CfnOutput(this, 'IngestFunctionArnOutput', {
      value: ingestFunction.functionArn,
    });
  }
}

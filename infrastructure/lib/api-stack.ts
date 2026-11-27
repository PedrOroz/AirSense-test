import * as path from 'path';
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  StackProps,
  aws_apigateway as apigateway,
  aws_apigatewayv2 as apigwv2,
  aws_apigatewayv2_integrations as apigwv2Integrations,
  aws_iam as iam,
  aws_lambda as lambda,
  aws_logs as logs,
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import {
  API_FUNCTION_NAME,
  CORS_ALLOWED_ORIGINS,
  DEVICE_THING_NAME,
  ENVIRONMENT,
  READINGS_TABLE_NAME,
} from './config';

export interface AirsenseApiStackProps extends StackProps {
  queryRole: iam.IRole;
  allowedOrigins?: string[];
}

const READ_ROUTES = [
  '/api/health',
  '/health',
  '/api/sensors/latest',
  '/readings/latest',
  '/api/sensors/status',
  '/readings/status',
  '/api/history/readings',
  '/readings/history',
  '/api/history/stats',
  '/readings/stats',
  '/api/history/summary',
  '/api/history/export',
  '/readings/export',
];

export class AirsenseApiStack extends Stack {
  constructor(scope: Construct, id: string, props: AirsenseApiStackProps) {
    super(scope, id, { ...props, env: { ...ENVIRONMENT } });

    const allowedOrigins = props.allowedOrigins ?? CORS_ALLOWED_ORIGINS;

    const queryFunction = new lambda.Function(this, 'QueryFunction', {
      functionName: API_FUNCTION_NAME,
      runtime: lambda.Runtime.PYTHON_3_13,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'lambda', 'query')),
      role: props.queryRole,
      timeout: Duration.seconds(15),
      memorySize: 256,
      environment: {
        READINGS_TABLE_NAME,
        DEFAULT_DEVICE_ID: DEVICE_THING_NAME,
        CORS_ALLOWED_ORIGINS: allowedOrigins.join(','),
        LOG_LEVEL: 'INFO',
      },
      description: 'Serves AirSense read endpoints from DynamoDB',
    });

    const accessLogGroup = new logs.LogGroup(this, 'AccessLogGroup', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'airsense-api',
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: allowedOrigins,
        allowMethods: [apigwv2.CorsHttpMethod.GET, apigwv2.CorsHttpMethod.OPTIONS],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: Duration.hours(1),
      },
    });

    new apigwv2.HttpStage(this, 'DefaultStage', {
      httpApi,
      stageName: '$default',
      autoDeploy: true,
      throttle: {
        rateLimit: 1,
        burstLimit: 60,
      },
      accessLogSettings: {
        destination: new apigwv2.LogGroupLogDestination(accessLogGroup),
        format: apigateway.AccessLogFormat.custom(
          JSON.stringify({
            requestId: '$context.requestId',
            sourceIp: '$context.identity.sourceIp',
            httpMethod: '$context.httpMethod',
            path: '$context.path',
            status: '$context.status',
            responseLatency: '$context.responseLatency',
          }),
        ),
      },
    });

    const integration = new apigwv2Integrations.HttpLambdaIntegration(
      'QueryIntegration',
      queryFunction,
    );
    for (const routePath of READ_ROUTES) {
      httpApi.addRoutes({
        path: routePath,
        methods: [apigwv2.HttpMethod.GET],
        integration,
      });
    }

    new CfnOutput(this, 'ApiEndpointOutput', {
      value: httpApi.apiEndpoint,
    });
    new CfnOutput(this, 'QueryFunctionArnOutput', {
      value: queryFunction.functionArn,
    });
    new CfnOutput(this, 'AccessLogGroupNameOutput', {
      value: accessLogGroup.logGroupName,
    });
  }
}

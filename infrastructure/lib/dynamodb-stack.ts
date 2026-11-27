import { RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import { aws_dynamodb as dynamodb } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { ENVIRONMENT, READINGS_GSI_NAME, READINGS_TABLE_NAME } from './config';

export class AirsenseDynamoDbStack extends Stack {
  public readonly readingsTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, { ...props, env: { ...ENVIRONMENT } });

    this.readingsTable = new dynamodb.Table(this, 'ReadingsTable', {
      tableName: READINGS_TABLE_NAME,
      partitionKey: { name: 'device_id', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'measured_at', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
      deletionProtection: true,
    });

    this.readingsTable.addGlobalSecondaryIndex({
      indexName: READINGS_GSI_NAME,
      partitionKey: { name: 'source', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'measured_at', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
  }
}

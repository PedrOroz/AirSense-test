import { readFileSync } from 'fs';
import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import { aws_iot as iot } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import {
  AWS_ACCOUNT,
  AWS_REGION,
  CERTIFICATE_SIGNING_REQUEST_PATH,
  DEVICE_THING_NAME,
  ENVIRONMENT,
  INGEST_FUNCTION_NAME,
  MEASUREMENT_TOPIC,
  MEASUREMENT_TOPIC_FILTER,
} from './config';

export class AirsenseIotStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, { ...props, env: { ...ENVIRONMENT } });

    const thing = new iot.CfnThing(this, 'Thing', {
      thingName: DEVICE_THING_NAME,
    });

    const certificateSigningRequest = readFileSync(CERTIFICATE_SIGNING_REQUEST_PATH, 'utf8').trim();

    const certificate = new iot.CfnCertificate(this, 'Certificate', {
      certificateSigningRequest,
      certificateMode: 'DEFAULT',
      status: 'ACTIVE',
    });

    const policyName = 'airsense-uno-policy';

    const policy = new iot.CfnPolicy(this, 'DevicePolicy', {
      policyName,
      policyDocument: {
        Version: '2012-10-17',
        Statement: [
          {
            Sid: 'AllowConnect',
            Effect: 'Allow',
            Action: ['iot:Connect'],
            Resource: `arn:aws:iot:${AWS_REGION}:${AWS_ACCOUNT}:client/${DEVICE_THING_NAME}`,
          },
          {
            Sid: 'AllowPublishMeasurements',
            Effect: 'Allow',
            Action: ['iot:Publish'],
            Resource: `arn:aws:iot:${AWS_REGION}:${AWS_ACCOUNT}:topic/${MEASUREMENT_TOPIC}`,
          },
          {
            Sid: 'AllowSubscribeMeasurements',
            Effect: 'Allow',
            Action: ['iot:Subscribe'],
            Resource: `arn:aws:iot:${AWS_REGION}:${AWS_ACCOUNT}:topicfilter/${MEASUREMENT_TOPIC_FILTER}`,
          },
          {
            Sid: 'AllowReceiveMeasurements',
            Effect: 'Allow',
            Action: ['iot:Receive'],
            Resource: `arn:aws:iot:${AWS_REGION}:${AWS_ACCOUNT}:topic/${MEASUREMENT_TOPIC}`,
          },
        ],
      },
    });

    const thingCertificateAttachment = new iot.CfnThingPrincipalAttachment(this, 'ThingCertificateAttachment', {
      thingName: DEVICE_THING_NAME,
      principal: certificate.attrArn,
    });
    thingCertificateAttachment.addResourceDependency(thing);

    const policyCertificateAttachment = new iot.CfnPolicyPrincipalAttachment(this, 'PolicyCertificateAttachment', {
      policyName,
      principal: certificate.attrArn,
    });
    policyCertificateAttachment.addResourceDependency(policy);

    new iot.CfnTopicRule(this, 'MeasurementRule', {
      ruleName: 'airsense_measurement_rule',
      topicRulePayload: {
        sql: `SELECT *, topic() AS mqtt_topic FROM '${MEASUREMENT_TOPIC_FILTER}'`,
        awsIotSqlVersion: '2016-03-23',
        ruleDisabled: false,
        actions: [
          {
            lambda: {
              functionArn: `arn:aws:lambda:${AWS_REGION}:${AWS_ACCOUNT}:function:${INGEST_FUNCTION_NAME}`,
            },
          },
        ],
      },
    });

    new CfnOutput(this, 'ThingNameOutput', { value: DEVICE_THING_NAME });
    new CfnOutput(this, 'MeasurementTopicOutput', { value: MEASUREMENT_TOPIC });
    new CfnOutput(this, 'CertificateArnOutput', { value: certificate.attrArn });
  }
}

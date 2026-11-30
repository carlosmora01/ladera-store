import { join } from 'node:path';

import type { Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { LogGroup } from 'aws-cdk-lib/aws-logs';
import { beforeAll, describe, expect, it } from '@jest/globals';

import {
  alarmName,
  logMetricsNamespace,
  METRICS_NAMESPACE,
  resourceName,
  type AlarmName,
} from '../../src/config/names.js';
import { OperationsAlarms } from '../../src/constructs/operations-alarms.construct.js';
import { resourcesOfType } from '../support/template-queries.js';
import { newTestStack, STUB_ASSETS_DIR, TEST_ALERT_EMAIL } from '../support/test-app.js';

const ALARMS: readonly AlarmName[] = [
  'pending-unresolved',
  'pending-lookup-alerts',
  'reconcile-heartbeat',
  'paid-without-stock',
  'api-5xx',
  'api-throttles',
];
const FIVE_MINUTES = 300;
const STAGE_DIMENSION = [{ Name: 'Stage', Value: 'dev' }];

let stack: Stack;
let template: Template;
let apiFunction: LambdaFunction;
let httpApi: HttpApi;
let apiLogs: LogGroup;
let reconcileLogs: LogGroup;

beforeAll(() => {
  stack = newTestStack();
  apiFunction = new LambdaFunction(stack, 'ApiFunction', {
    runtime: Runtime.NODEJS_24_X,
    handler: 'index.handler',
    code: Code.fromAsset(join(STUB_ASSETS_DIR, 'api')),
  });
  httpApi = new HttpApi(stack, 'HttpApi');
  apiLogs = new LogGroup(stack, 'ApiLogs');
  reconcileLogs = new LogGroup(stack, 'ReconcileLogs');
  new OperationsAlarms(stack, 'Alarms', {
    stage: 'dev',
    alertEmail: TEST_ALERT_EMAIL,
    apiFunction,
    httpApi,
    logGroups: [apiLogs, reconcileLogs],
  });
  template = Template.fromStack(stack);
});

const topicRef = (): unknown => {
  const [topic] = resourcesOfType(template, 'AWS::SNS::Topic');
  return { Ref: topic?.logicalId };
};

const alarmProps = (alarm: AlarmName): Record<string, unknown> => {
  const found = resourcesOfType(template, 'AWS::CloudWatch::Alarm').find(
    (candidate) => candidate.properties.AlarmName === alarmName('dev', alarm),
  );
  if (found === undefined) throw new Error(`no alarm ${alarm}`);
  return { ...found.properties };
};

describe('operations alarms', () => {
  it('creates the alarm topic with an email subscription', () => {
    template.resourceCountIs('AWS::SNS::Topic', 1);
    template.hasResourceProperties('AWS::SNS::Topic', { TopicName: resourceName('dev', 'alarms') });
    template.resourceCountIs('AWS::SNS::Subscription', 1);
    template.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: TEST_ALERT_EMAIL,
      TopicArn: topicRef(),
    });
  });

  it('creates the six alarms with stage-prefixed names, each notifying the topic on ALARM and OK', () => {
    const alarms = resourcesOfType(template, 'AWS::CloudWatch::Alarm');

    expect(alarms.map((alarm) => alarm.properties.AlarmName).sort()).toEqual(
      ALARMS.map((alarm) => alarmName('dev', alarm)).sort(),
    );
    for (const alarm of alarms) {
      expect(alarm.properties.AlarmActions).toEqual([topicRef()]);
      expect(alarm.properties.OKActions).toEqual([topicRef()]);
    }
  });

  it('pending-unresolved fires when checked minus settled stays at 1 or more for six 5-minute periods', () => {
    const metricStat = (metricName: string) => ({
      MetricStat: {
        Metric: { Namespace: METRICS_NAMESPACE, MetricName: metricName, Dimensions: STAGE_DIMENSION },
        Period: FIVE_MINUTES,
        Stat: 'Sum',
      },
      ReturnData: false,
    });

    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: alarmName('dev', 'pending-unresolved'),
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      Threshold: 1,
      EvaluationPeriods: 6,
      DatapointsToAlarm: 6,
      TreatMissingData: 'notBreaching',
      Metrics: Match.arrayEquals([
        Match.objectLike({ Expression: 'FILL(checked, 0) - FILL(settled, 0)', ReturnData: true }),
        Match.objectLike({ Id: 'checked', ...metricStat('PendingChecked') }),
        Match.objectLike({ Id: 'settled', ...metricStat('PendingSettled') }),
      ]),
    });
  });

  it('pending-lookup-alerts fires on any PendingAlerts', () => {
    expect(alarmProps('pending-lookup-alerts')).toMatchObject({
      Namespace: METRICS_NAMESPACE,
      MetricName: 'PendingAlerts',
      Statistic: 'Sum',
      Period: FIVE_MINUTES,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      Threshold: 1,
      EvaluationPeriods: 1,
      DatapointsToAlarm: 1,
      TreatMissingData: 'notBreaching',
    });
  });

  it('reconcile-heartbeat treats missing data as breaching', () => {
    expect(alarmProps('reconcile-heartbeat')).toMatchObject({
      Namespace: METRICS_NAMESPACE,
      MetricName: 'PendingChecked',
      Statistic: 'SampleCount',
      Period: FIVE_MINUTES,
      ComparisonOperator: 'LessThanThreshold',
      Threshold: 1,
      EvaluationPeriods: 3,
      DatapointsToAlarm: 3,
      TreatMissingData: 'breaching',
    });
  });

  it('paid-without-stock counts the PAID_WITHOUT_STOCK term in both log groups', () => {
    const filters = resourcesOfType(template, 'AWS::Logs::MetricFilter');

    expect(filters.map((filter) => filter.properties.LogGroupName)).toEqual(
      expect.arrayContaining([
        stack.resolve(apiLogs.logGroupName) as unknown,
        stack.resolve(reconcileLogs.logGroupName) as unknown,
      ]),
    );
    expect(filters).toHaveLength(2);
    for (const filter of filters) {
      expect(filter.properties.FilterPattern).toBe('"PAID_WITHOUT_STOCK"');
      expect(filter.properties.MetricTransformations).toEqual([
        { MetricName: 'PaidWithoutStock', MetricNamespace: logMetricsNamespace('dev'), MetricValue: '1' },
      ]);
    }
    expect(alarmProps('paid-without-stock')).toMatchObject({
      Namespace: logMetricsNamespace('dev'),
      MetricName: 'PaidWithoutStock',
      Statistic: 'Sum',
      Period: FIVE_MINUTES,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      Threshold: 1,
      EvaluationPeriods: 1,
      TreatMissingData: 'notBreaching',
    });
  });

  it('api-5xx and api-throttles watch the HTTP API and the api function', () => {
    expect(alarmProps('api-5xx')).toMatchObject({
      Namespace: 'AWS/ApiGateway',
      MetricName: '5xx',
      Dimensions: [{ Name: 'ApiId', Value: stack.resolve(httpApi.apiId) as unknown }],
      Statistic: 'Sum',
      Period: FIVE_MINUTES,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      Threshold: 5,
      EvaluationPeriods: 1,
      TreatMissingData: 'notBreaching',
    });
    expect(alarmProps('api-throttles')).toMatchObject({
      Namespace: 'AWS/Lambda',
      MetricName: 'Throttles',
      Dimensions: [{ Name: 'FunctionName', Value: stack.resolve(apiFunction.functionName) as unknown }],
      Statistic: 'Sum',
      Period: FIVE_MINUTES,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      Threshold: 1,
      EvaluationPeriods: 1,
      TreatMissingData: 'notBreaching',
    });
  });

  it('EMF alarms read the LaderaStore namespace with the Stage dimension', () => {
    for (const alarm of ['pending-lookup-alerts', 'reconcile-heartbeat'] as const) {
      expect(alarmProps(alarm)).toMatchObject({ Namespace: METRICS_NAMESPACE, Dimensions: STAGE_DIMENSION });
    }
    const metrics = alarmProps('pending-unresolved').Metrics as { MetricStat?: { Metric: unknown } }[];
    const read = metrics.flatMap((metric) =>
      metric.MetricStat === undefined ? [] : [metric.MetricStat.Metric],
    );

    expect(read).toHaveLength(2);
    for (const metric of read) {
      expect(metric).toMatchObject({ Namespace: METRICS_NAMESPACE, Dimensions: STAGE_DIMENSION });
    }
  });
});

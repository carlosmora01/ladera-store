import { Duration } from 'aws-cdk-lib';
import type { IHttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import {
  Alarm,
  ComparisonOperator,
  MathExpression,
  Metric,
  TreatMissingData,
  type IMetric,
} from 'aws-cdk-lib/aws-cloudwatch';
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { FilterPattern, MetricFilter, type ILogGroup } from 'aws-cdk-lib/aws-logs';
import { Topic } from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

import {
  alarmName,
  logMetricsNamespace,
  METRICS_NAMESPACE,
  resourceName,
  type AlarmName,
  type Stage,
} from '../config/names.js';

export interface OperationsAlarmsProps {
  readonly stage: Stage;
  readonly alertEmail: string;
  readonly apiFunction: IFunction;
  readonly httpApi: IHttpApi;
  readonly logGroups: readonly ILogGroup[];
}

interface AlarmSpec {
  readonly metric: IMetric;
  readonly operator: ComparisonOperator;
  readonly threshold: number;
  readonly evaluationPeriods: number;
  /** Periodos que deben incumplir dentro de los evaluados. */
  readonly datapointsToAlarm: number;
  readonly missingData: TreatMissingData;
}

const PERIOD = Duration.minutes(5);
const STAT_SUM = 'Sum';
const STAT_SAMPLES = 'SampleCount';
// Código que registra el backend cuando un pago aprobado no encuentra stock.
const PAID_WITHOUT_STOCK_TERM = '"PAID_WITHOUT_STOCK"';
const PAID_WITHOUT_STOCK_METRIC = 'PaidWithoutStock';

/** Alarmas de operación que avisan al tema SNS en alarma y al volver a OK. */
export class OperationsAlarms extends Construct {
  readonly topic: Topic;
  readonly alarms: Readonly<Record<AlarmName, Alarm>>;

  constructor(scope: Construct, id: string, props: OperationsAlarmsProps) {
    super(scope, id);
    const { stage } = props;

    this.topic = new Topic(this, 'Topic', { topicName: resourceName(stage, 'alarms') });
    this.topic.addSubscription(new EmailSubscription(props.alertEmail));

    this.addPaidWithoutStockFilters(props);

    const specs = this.specsFor(props);
    this.alarms = {
      'pending-unresolved': this.createAlarm(stage, 'pending-unresolved', specs['pending-unresolved']),
      'pending-lookup-alerts': this.createAlarm(
        stage,
        'pending-lookup-alerts',
        specs['pending-lookup-alerts'],
      ),
      'reconcile-heartbeat': this.createAlarm(stage, 'reconcile-heartbeat', specs['reconcile-heartbeat']),
      'paid-without-stock': this.createAlarm(stage, 'paid-without-stock', specs['paid-without-stock']),
      'api-5xx': this.createAlarm(stage, 'api-5xx', specs['api-5xx']),
      'api-throttles': this.createAlarm(stage, 'api-throttles', specs['api-throttles']),
    };
  }

  // Un filtro por grupo de logs: cuenta 1 por cada línea que lleva el término.
  private addPaidWithoutStockFilters(props: OperationsAlarmsProps): void {
    props.logGroups.forEach((logGroup, index) => {
      new MetricFilter(this, `PaidWithoutStockFilter${String(index)}`, {
        logGroup,
        filterPattern: FilterPattern.literal(PAID_WITHOUT_STOCK_TERM),
        metricNamespace: logMetricsNamespace(props.stage),
        metricName: PAID_WITHOUT_STOCK_METRIC,
        metricValue: '1',
      });
    });
  }

  // Métrica EMF del barrido, con la dimensión `Stage`.
  private emfMetric(stage: Stage, metricName: string, statistic: string): Metric {
    return new Metric({
      namespace: METRICS_NAMESPACE,
      metricName,
      dimensionsMap: { Stage: stage },
      statistic,
      period: PERIOD,
    });
  }

  private specsFor(props: OperationsAlarmsProps): Record<AlarmName, AlarmSpec> {
    const { stage } = props;
    const atLeast = ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD;
    return {
      'pending-unresolved': {
        metric: new MathExpression({
          expression: 'FILL(checked, 0) - FILL(settled, 0)',
          usingMetrics: {
            checked: this.emfMetric(stage, 'PendingChecked', STAT_SUM),
            settled: this.emfMetric(stage, 'PendingSettled', STAT_SUM),
          },
          period: PERIOD,
        }),
        operator: atLeast,
        threshold: 1,
        evaluationPeriods: 7,
        datapointsToAlarm: 6,
        missingData: TreatMissingData.NOT_BREACHING,
      },
      'pending-lookup-alerts': {
        metric: this.emfMetric(stage, 'PendingAlerts', STAT_SUM),
        operator: atLeast,
        threshold: 1,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        missingData: TreatMissingData.NOT_BREACHING,
      },
      'reconcile-heartbeat': {
        metric: this.emfMetric(stage, 'PendingChecked', STAT_SAMPLES),
        operator: ComparisonOperator.LESS_THAN_THRESHOLD,
        threshold: 1,
        evaluationPeriods: 3,
        datapointsToAlarm: 3,
        missingData: TreatMissingData.BREACHING,
      },
      'paid-without-stock': {
        metric: new Metric({
          namespace: logMetricsNamespace(stage),
          metricName: PAID_WITHOUT_STOCK_METRIC,
          statistic: STAT_SUM,
          period: PERIOD,
        }),
        operator: atLeast,
        threshold: 1,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        missingData: TreatMissingData.NOT_BREACHING,
      },
      'api-5xx': {
        metric: props.httpApi.metricServerError({ statistic: STAT_SUM, period: PERIOD }),
        operator: atLeast,
        threshold: 5,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        missingData: TreatMissingData.NOT_BREACHING,
      },
      'api-throttles': {
        metric: props.apiFunction.metricThrottles({ statistic: STAT_SUM, period: PERIOD }),
        operator: atLeast,
        threshold: 1,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        missingData: TreatMissingData.NOT_BREACHING,
      },
    };
  }

  private createAlarm(stage: Stage, name: AlarmName, spec: AlarmSpec): Alarm {
    const alarm = new Alarm(this, name, {
      alarmName: alarmName(stage, name),
      metric: spec.metric,
      comparisonOperator: spec.operator,
      threshold: spec.threshold,
      evaluationPeriods: spec.evaluationPeriods,
      datapointsToAlarm: spec.datapointsToAlarm,
      treatMissingData: spec.missingData,
    });
    alarm.addAlarmAction(new SnsAction(this.topic));
    alarm.addOkAction(new SnsAction(this.topic));
    return alarm;
  }
}

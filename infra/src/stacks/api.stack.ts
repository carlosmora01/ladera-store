import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

import type { LambdaAssets } from '../config/lambda-assets.js';
import { OUTPUTS, type Stage } from '../config/names.js';
import type { StageSettings } from '../config/stage-settings.js';
import { ApiFunctions } from '../constructs/api-functions.construct.js';
import { OperationsAlarms } from '../constructs/operations-alarms.construct.js';
import { PublicHttpApi } from '../constructs/public-http-api.construct.js';

export interface ApiStackProps extends StackProps {
  readonly stage: Stage;
  readonly settings: StageSettings;
  readonly table: ITable;
  readonly gatewayBaseUrl: string;
  readonly alertEmail: string;
  readonly assets: LambdaAssets;
}

/** Funciones del backend, API HTTP y alarmas de operación. */
export class ApiStack extends Stack {
  /** Origen del API para CloudFront. */
  readonly apiDomainName: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    const { stage, settings, table, gatewayBaseUrl, alertEmail, assets, ...stackProps } = props;
    super(scope, id, stackProps);

    const functions = new ApiFunctions(this, 'Functions', { stage, settings, table, gatewayBaseUrl, assets });
    const publicApi = new PublicHttpApi(this, 'PublicApi', {
      stage,
      settings,
      handler: functions.apiFunction,
    });
    const alarms = new OperationsAlarms(this, 'Alarms', {
      stage,
      alertEmail,
      apiFunction: functions.apiFunction,
      httpApi: publicApi.httpApi,
      logGroups: [functions.logGroups.api, functions.logGroups.reconcile],
    });

    this.apiDomainName = publicApi.domainName;

    new CfnOutput(this, OUTPUTS.apiEndpoint, { value: publicApi.httpApi.apiEndpoint });
    new CfnOutput(this, OUTPUTS.apiFunctionName, { value: functions.apiFunction.functionName });
    new CfnOutput(this, OUTPUTS.reconcileFunctionName, { value: functions.reconcileFunction.functionName });
    new CfnOutput(this, OUTPUTS.alarmTopicArn, { value: alarms.topic.topicArn });
  }
}

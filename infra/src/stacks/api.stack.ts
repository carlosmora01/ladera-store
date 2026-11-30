import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

import type { CustomDomain } from '../config/deploy-config.js';
import type { LambdaAssets } from '../config/lambda-assets.js';
import { API_SUBDOMAIN, OUTPUTS, type Stage } from '../config/names.js';
import type { StageSettings } from '../config/stage-settings.js';
import { ApiEdge } from '../constructs/api-edge.construct.js';
import { ApiFunctions } from '../constructs/api-functions.construct.js';
import { hostName } from '../constructs/custom-domain.js';
import { OperationsAlarms } from '../constructs/operations-alarms.construct.js';
import { PublicHttpApi } from '../constructs/public-http-api.construct.js';

export interface ApiStackProps extends StackProps {
  readonly stage: Stage;
  readonly settings: StageSettings;
  readonly table: ITable;
  readonly gatewayBaseUrl: string;
  readonly gatewayPublicKey: string;
  readonly alertEmail: string;
  readonly assets: LambdaAssets;
  /** Con dominio propio, el API también sirve en `api.<dominio>`. */
  readonly customDomain?: CustomDomain;
}

/** Funciones del backend, API HTTP y alarmas de operación. */
export class ApiStack extends Stack {
  /** Origen del API para CloudFront. */
  readonly apiDomainName: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    const {
      stage,
      settings,
      table,
      gatewayBaseUrl,
      gatewayPublicKey,
      alertEmail,
      assets,
      customDomain,
      ...stackProps
    } = props;
    super(scope, id, stackProps);

    const functions = new ApiFunctions(this, 'Functions', {
      stage,
      settings,
      table,
      gatewayBaseUrl,
      gatewayPublicKey,
      assets,
    });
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

    if (customDomain !== undefined) {
      new ApiEdge(this, 'ApiEdge', { stage, apiDomainName: this.apiDomainName, customDomain });
      new CfnOutput(this, OUTPUTS.publicApiUrl, {
        value: `https://${hostName(customDomain, API_SUBDOMAIN)}`,
      });
    }

    new CfnOutput(this, OUTPUTS.apiEndpoint, { value: publicApi.httpApi.apiEndpoint });
    new CfnOutput(this, OUTPUTS.apiFunctionName, { value: functions.apiFunction.functionName });
    new CfnOutput(this, OUTPUTS.reconcileFunctionName, { value: functions.reconcileFunction.functionName });
    new CfnOutput(this, OUTPUTS.alarmTopicArn, { value: alarms.topic.topicArn });
  }
}

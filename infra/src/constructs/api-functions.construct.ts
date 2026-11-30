import { CustomResource, Duration, FileSystem, RemovalPolicy, Stack } from 'aws-cdk-lib';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { LogGroup } from 'aws-cdk-lib/aws-logs';
import { Schedule, ScheduleExpression } from 'aws-cdk-lib/aws-scheduler';
import { LambdaInvoke } from 'aws-cdk-lib/aws-scheduler-targets';
import { Provider } from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

import type { LambdaAssets } from '../config/lambda-assets.js';
import {
  functionName,
  GSI1,
  parameterNames,
  resourceName,
  type FunctionPart,
  type Stage,
} from '../config/names.js';
import type { StageSettings } from '../config/stage-settings.js';
import { buildFunctionEnvironment } from './function-environment.js';

export interface ApiFunctionsProps {
  readonly stage: Stage;
  readonly settings: StageSettings;
  readonly table: ITable;
  readonly gatewayBaseUrl: string;
  readonly gatewayPublicKey: string;
  readonly assets: LambdaAssets;
}

// Prefijo del grupo de logs que Lambda usa por defecto.
const LAMBDA_LOG_GROUP_PREFIX = '/aws/lambda/';
const MEMORY_MB = 512;
const TIMEOUTS: Readonly<Record<FunctionPart, Duration>> = {
  api: Duration.seconds(25),
  reconcile: Duration.minutes(4),
  seed: Duration.minutes(1),
};
const RECONCILE_EVERY = Duration.minutes(5);

const TABLE_READ_WRITE = [
  'dynamodb:BatchGetItem',
  'dynamodb:ConditionCheckItem',
  'dynamodb:GetItem',
  'dynamodb:PutItem',
  'dynamodb:Query',
  'dynamodb:UpdateItem',
];
const TABLE_SEED = ['dynamodb:BatchGetItem', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'];
const SSM_READ = ['ssm:GetParameter', 'ssm:GetParameters'];

/** Funciones del backend, siembra del catálogo y barrido programado. */
export class ApiFunctions extends Construct {
  readonly apiFunction: LambdaFunction;
  readonly reconcileFunction: LambdaFunction;
  readonly seedFunction: LambdaFunction;
  readonly logGroups: { readonly api: LogGroup; readonly reconcile: LogGroup; readonly seed: LogGroup };

  constructor(
    scope: Construct,
    id: string,
    private readonly props: ApiFunctionsProps,
  ) {
    super(scope, id);
    const { stage, settings, table, assets } = props;

    this.logGroups = {
      api: this.createFunctionLogGroup('api'),
      reconcile: this.createFunctionLogGroup('reconcile'),
      seed: this.createFunctionLogGroup('seed'),
    };
    this.apiFunction = this.createFunction('api', assets.api, true);
    this.reconcileFunction = this.createFunction('reconcile', assets.reconcile, false, { retryAttempts: 0 });
    this.seedFunction = this.createFunction('seed', assets.seed, false);

    this.grantTable(this.apiFunction, TABLE_READ_WRITE, true);
    this.grantTable(this.reconcileFunction, TABLE_READ_WRITE, true);
    this.grantTable(this.seedFunction, TABLE_SEED, false);

    const names = parameterNames(stage);
    const gateway = [names.privateKey, names.integritySecret, names.eventsSecret];
    this.grantParameters(this.apiFunction, [...gateway, names.originVerifySecret]);
    this.grantParameters(this.reconcileFunction, gateway);

    this.seedCatalog(settings, table.tableName, assets.seed);
    this.scheduleReconcile(stage);
  }

  private createFunctionLogGroup(part: FunctionPart): LogGroup {
    return new LogGroup(this, `${part}Logs`, {
      logGroupName: `${LAMBDA_LOG_GROUP_PREFIX}${functionName(this.props.stage, part)}`,
      retention: this.props.settings.logRetention,
      removalPolicy: RemovalPolicy.DESTROY,
    });
  }

  private createFunction(
    part: FunctionPart,
    assetPath: string,
    withOriginVerify: boolean,
    extra: { retryAttempts?: number } = {},
  ): LambdaFunction {
    return new LambdaFunction(this, `${part}Function`, {
      functionName: functionName(this.props.stage, part),
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: MEMORY_MB,
      timeout: TIMEOUTS[part],
      handler: 'index.handler',
      code: Code.fromAsset(assetPath),
      environment: buildFunctionEnvironment({
        stage: this.props.stage,
        tableName: this.props.table.tableName,
        gatewayBaseUrl: this.props.gatewayBaseUrl,
        gatewayPublicKey: this.props.gatewayPublicKey,
        withOriginVerify,
      }),
      logGroup: this.logGroups[part],
      ...extra,
    });
  }

  private grantTable(fn: LambdaFunction, actions: string[], withIndex: boolean): void {
    const { tableArn } = this.props.table;
    fn.addToRolePolicy(
      new PolicyStatement({
        actions,
        resources: withIndex ? [tableArn, `${tableArn}/index/${GSI1}`] : [tableArn],
      }),
    );
  }

  private grantParameters(fn: LambdaFunction, parameters: string[]): void {
    const stack = Stack.of(this);
    fn.addToRolePolicy(
      new PolicyStatement({
        actions: SSM_READ,
        resources: parameters.map((name) =>
          stack.formatArn({ service: 'ssm', resource: 'parameter', resourceName: name.replace(/^\//, '') }),
        ),
      }),
    );
  }

  // `seed` corre al crear la pila y cuando cambia la huella de su paquete.
  private seedCatalog(settings: StageSettings, tableName: string, seedAssetPath: string): void {
    const provider = new Provider(this, 'SeedProvider', {
      onEventHandler: this.seedFunction,
      logGroup: new LogGroup(this, 'SeedProviderLogs', {
        retention: settings.logRetention,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    new CustomResource(this, 'CatalogSeed', {
      serviceToken: provider.serviceToken,
      resourceType: 'Custom::CatalogSeed',
      properties: { TableName: tableName, BundleFingerprint: FileSystem.fingerprint(seedAssetPath) },
    });
  }

  private scheduleReconcile(stage: Stage): void {
    new Schedule(this, 'ReconcileSchedule', {
      scheduleName: resourceName(stage, 'reconcile'),
      schedule: ScheduleExpression.rate(RECONCILE_EVERY),
      target: new LambdaInvoke(this.reconcileFunction, { retryAttempts: 0 }),
    });
  }
}

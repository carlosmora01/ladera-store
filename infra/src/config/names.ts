// Única fuente de los nombres de recursos, parámetros y salidas. Nada de esto se escribe como literal
// en otro archivo: cambiar un nombre es cambiarlo aquí.

export const REGION = 'us-east-1';
// Calificador por defecto de `cdk bootstrap`: nombra los roles y el bucket de CDK.
export const CDK_QUALIFIER = 'hnb659fds';

export const STAGES = ['dev', 'prod'] as const;
export type Stage = (typeof STAGES)[number];

export const STACK_PARTS = ['data', 'api', 'web'] as const;
export type StackPart = (typeof STACK_PARTS)[number];

// Cada función vive en una carpeta del mismo nombre dentro de la carpeta de paquetes.
export const FUNCTION_PARTS = ['api', 'reconcile', 'seed'] as const;
export type FunctionPart = (typeof FUNCTION_PARTS)[number];

export type AlarmName =
  | 'pending-unresolved'
  | 'pending-lookup-alerts'
  | 'reconcile-heartbeat'
  | 'paid-without-stock'
  | 'api-5xx'
  | 'api-throttles';

const PREFIX = 'ladera-store';

export const BOOTSTRAP_STACK_NAME = `${PREFIX}-bootstrap`;
export const DEPLOY_ROLE_NAME = `${PREFIX}-github-deploy`;
export const BUDGET_NAME = `${PREFIX}-monthly`;
export const ASSUME_CDK_ROLES_POLICY_NAME = 'assume-cdk-bootstrap-roles';
export const METRICS_NAMESPACE = 'LaderaStore';
export const ORIGIN_VERIFY_HEADER = 'x-origin-verify';
export const GSI1 = 'GSI1';
export const PROJECT_TAG = PREFIX;
export const WWW_SUBDOMAIN = 'www';
export const API_SUBDOMAIN = 'api';

// Sufijos de `resourceName` de los recursos del borde.
export const EDGE_RESOURCES = {
  spaRewrite: 'spa-rewrite',
  siteHeaders: 'site-headers',
  apiHeaders: 'api-headers',
  apiEdgeHeaders: 'api-edge-headers',
  openapiHeaders: 'openapi-headers',
  apiEdge: 'api-edge',
} as const;

/** `ladera-store-<etapa>` o `ladera-store-<etapa>-<sufijo>`. */
export function resourceName(stage: Stage, suffix?: string): string {
  return suffix === undefined ? `${PREFIX}-${stage}` : `${PREFIX}-${stage}-${suffix}`;
}

export function stackName(stage: Stage, part: StackPart): string {
  return resourceName(stage, part);
}

export function tableName(stage: Stage): string {
  return resourceName(stage);
}

export function functionName(stage: Stage, fn: FunctionPart): string {
  return resourceName(stage, fn);
}

export function alarmName(stage: Stage, alarm: AlarmName): string {
  return resourceName(stage, alarm);
}

/** Espacio de nombres de las métricas que salen de los logs (`LaderaStore/<etapa>`). */
export function logMetricsNamespace(stage: Stage): string {
  return `${METRICS_NAMESPACE}/${stage}`;
}

export interface ParameterNames {
  readonly privateKey: string;
  readonly integritySecret: string;
  readonly eventsSecret: string;
  readonly originVerifySecret: string;
}

/** Parámetros de SSM de la etapa: los tres de la pasarela (SecureString) y el secreto de origen. */
export function parameterNames(stage: Stage): ParameterNames {
  const base = `/${PREFIX}/${stage}`;
  return {
    privateKey: `${base}/payment-gateway/private-key`,
    integritySecret: `${base}/payment-gateway/integrity-secret`,
    eventsSecret: `${base}/payment-gateway/events-secret`,
    originVerifySecret: `${base}/origin-verify-secret`,
  };
}

// Claves de las salidas de las pilas: son las que lee `cdk-outputs.json`.
export const OUTPUTS = {
  tableName: 'TableName',
  apiEndpoint: 'ApiEndpoint',
  publicApiUrl: 'PublicApiUrl',
  apiFunctionName: 'ApiFunctionName',
  reconcileFunctionName: 'ReconcileFunctionName',
  alarmTopicArn: 'AlarmTopicArn',
  siteUrl: 'SiteUrl',
  distributionId: 'DistributionId',
  siteBucketName: 'SiteBucketName',
  deployRoleArn: 'DeployRoleArn',
} as const;

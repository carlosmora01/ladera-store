import { parameterNames, type Stage } from '../config/names.js';

export interface FunctionEnvironmentInput {
  readonly stage: Stage;
  readonly tableName: string;
  readonly gatewayBaseUrl: string;
  readonly gatewayPublicKey: string;
  readonly withOriginVerify: boolean;
}

/** Variables que lee el backend: nombres de parámetros de SSM, nunca valores. */
export function buildFunctionEnvironment(input: FunctionEnvironmentInput): Record<string, string> {
  const parameters = parameterNames(input.stage);
  return {
    STAGE: input.stage,
    ADAPTERS: 'aws',
    TABLE_NAME: input.tableName,
    PAYMENT_GATEWAY_MODE: 'live',
    PAYMENT_GATEWAY_BASE_URL: input.gatewayBaseUrl,
    PAYMENT_GATEWAY_PUBLIC_KEY: input.gatewayPublicKey,
    PAYMENT_GATEWAY_ENVIRONMENT: 'test',
    PAYMENT_GATEWAY_SECRETS_SOURCE: 'ssm',
    PAYMENT_GATEWAY_PRIVATE_KEY_PARAM: parameters.privateKey,
    PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM: parameters.integritySecret,
    PAYMENT_GATEWAY_EVENTS_SECRET_PARAM: parameters.eventsSecret,
    ...(input.withOriginVerify ? { ORIGIN_VERIFY_SECRET_PARAM: parameters.originVerifySecret } : {}),
    NODE_OPTIONS: '--enable-source-maps',
  };
}

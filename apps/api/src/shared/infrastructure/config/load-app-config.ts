import type { z } from 'zod';

import {
  DEFAULT_AWS_REGION,
  DEFAULT_TABLE_NAME,
  FAKE_GATEWAY_SECRETS,
  envSchema,
  type AppConfig,
  type EnvVariables,
} from './app-config.schema.js';

/** La configuración no es válida. Lista los NOMBRES de las variables, nunca sus valores (pueden ser secretos). */
export class InvalidConfigError extends Error {
  constructor(readonly variables: readonly string[]) {
    super(`Invalid configuration. Check these environment variables: ${variables.join(', ')}.`);
    this.name = 'InvalidConfigError';
  }
}

function variablesOf(error: z.ZodError): string[] {
  const names = error.issues.map((issue) => String(issue.path[0]));
  return [...new Set(names)];
}

/** Reglas que dependen de más de una variable. Anota las que fallan en `invalid` y arma lo que pueda. */
function buildAppConfig(vars: EnvVariables, invalid: string[]): AppConfig {
  const required = (name: string, value: string | undefined): string => {
    if (value === undefined) invalid.push(name);
    return value ?? '';
  };
  const withKey = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> =>
    value === undefined ? {} : ({ [key]: value } as Record<K, V>);

  const live = vars.PAYMENT_GATEWAY_MODE === 'live';
  const awsAdapters = vars.ADAPTERS === 'aws';

  // Con DynamoDB de verdad, una región o tabla por omisión apuntaría a un lugar que nadie eligió.
  const region = awsAdapters
    ? required('AWS_REGION', vars.AWS_REGION)
    : (vars.AWS_REGION ?? DEFAULT_AWS_REGION);
  const tableName = awsAdapters
    ? required('TABLE_NAME', vars.TABLE_NAME)
    : (vars.TABLE_NAME ?? DEFAULT_TABLE_NAME);
  const baseUrl = live
    ? required('PAYMENT_GATEWAY_BASE_URL', vars.PAYMENT_GATEWAY_BASE_URL)
    : vars.PAYMENT_GATEWAY_BASE_URL;

  // En producción no hay datos en memoria ni pasarela falsa: los valores de la falsa son públicos.
  if (vars.STAGE === 'prod' && !awsAdapters) invalid.push('ADAPTERS');
  if (vars.STAGE === 'prod' && !live) invalid.push('PAYMENT_GATEWAY_MODE');
  if (vars.STAGE !== 'prod' && vars.PAYMENT_GATEWAY_ENVIRONMENT === 'prod')
    invalid.push('PAYMENT_GATEWAY_ENVIRONMENT');

  let secrets: AppConfig['gateway']['secrets'];
  if (vars.PAYMENT_GATEWAY_SECRETS_SOURCE === 'ssm') {
    secrets = {
      source: 'ssm',
      privateKeyParam: required('PAYMENT_GATEWAY_PRIVATE_KEY_PARAM', vars.PAYMENT_GATEWAY_PRIVATE_KEY_PARAM),
      integritySecretParam: required(
        'PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM',
        vars.PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM,
      ),
      eventsSecretParam: required(
        'PAYMENT_GATEWAY_EVENTS_SECRET_PARAM',
        vars.PAYMENT_GATEWAY_EVENTS_SECRET_PARAM,
      ),
    };
  } else {
    const pick = (name: string, value: string | undefined, fake: string): string =>
      live ? required(name, value) : (value ?? fake);
    secrets = {
      source: 'env',
      privateKey: pick(
        'PAYMENT_GATEWAY_PRIVATE_KEY',
        vars.PAYMENT_GATEWAY_PRIVATE_KEY,
        FAKE_GATEWAY_SECRETS.privateKey,
      ),
      integritySecret: pick(
        'PAYMENT_GATEWAY_INTEGRITY_SECRET',
        vars.PAYMENT_GATEWAY_INTEGRITY_SECRET,
        FAKE_GATEWAY_SECRETS.integritySecret,
      ),
      eventsSecret: pick(
        'PAYMENT_GATEWAY_EVENTS_SECRET',
        vars.PAYMENT_GATEWAY_EVENTS_SECRET,
        FAKE_GATEWAY_SECRETS.eventsSecret,
      ),
    };
  }

  const { ORIGIN_VERIFY_SECRET: secret, ORIGIN_VERIFY_SECRET_PARAM: secretParam } = vars;
  if (secret !== undefined && secretParam !== undefined)
    invalid.push('ORIGIN_VERIFY_SECRET', 'ORIGIN_VERIFY_SECRET_PARAM');
  const hasOriginVerify = secret !== undefined || secretParam !== undefined;

  return {
    stage: vars.STAGE,
    port: vars.PORT,
    adapters: vars.ADAPTERS,
    aws: { region, tableName, ...withKey('dynamoDbEndpoint', vars.DYNAMODB_ENDPOINT) },
    gateway: {
      mode: vars.PAYMENT_GATEWAY_MODE,
      ...withKey('baseUrl', baseUrl),
      environment: vars.PAYMENT_GATEWAY_ENVIRONMENT,
      eventsEnvironment: vars.PAYMENT_GATEWAY_EVENTS_ENVIRONMENT ?? vars.PAYMENT_GATEWAY_ENVIRONMENT,
      secrets,
    },
    ...(hasOriginVerify
      ? { originVerify: { ...withKey('secret', secret), ...withKey('secretParam', secretParam) } }
      : {}),
  };
}

/**
 * Lee y valida la configuración. Es el único lugar que interpreta el entorno: quien arranca el API le pasa
 * `process.env` y el resto del código recibe el `AppConfig` ya armado.
 */
export function loadAppConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) throw new InvalidConfigError(variablesOf(parsed.error));

  const invalid: string[] = [];
  const config = buildAppConfig(parsed.data, invalid);
  if (invalid.length > 0) throw new InvalidConfigError(invalid);
  return config;
}

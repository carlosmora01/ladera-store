import { DEFAULT_AWS_REGION, DEFAULT_TABLE_NAME, FAKE_GATEWAY_SECRETS } from './app-config.constants.js';
import type { AppConfig, EnvVariables } from './app-config.types.js';

/** Reglas que dependen de más de una variable. Anota las que fallan en `invalid` y arma lo que pueda. */
export function buildAppConfig(vars: EnvVariables, invalid: string[]): AppConfig {
  const required = (name: string, value: string | undefined): string => {
    if (value === undefined) invalid.push(name);
    return value ?? '';
  };
  const withKey = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> =>
    value === undefined ? {} : ({ [key]: value } as Record<K, V>);

  const live = vars.PAYMENT_GATEWAY_MODE === 'live';
  const awsAdapters = vars.ADAPTERS === 'aws';

  // Con DynamoDB real, la región y la tabla son obligatorias.
  const region = awsAdapters
    ? required('AWS_REGION', vars.AWS_REGION)
    : (vars.AWS_REGION ?? DEFAULT_AWS_REGION);
  const tableName = awsAdapters
    ? required('TABLE_NAME', vars.TABLE_NAME)
    : (vars.TABLE_NAME ?? DEFAULT_TABLE_NAME);
  const baseUrl = live
    ? required('PAYMENT_GATEWAY_BASE_URL', vars.PAYMENT_GATEWAY_BASE_URL)
    : vars.PAYMENT_GATEWAY_BASE_URL;
  const publicKey = live
    ? required('PAYMENT_GATEWAY_PUBLIC_KEY', vars.PAYMENT_GATEWAY_PUBLIC_KEY)
    : vars.PAYMENT_GATEWAY_PUBLIC_KEY;

  // En producción, solo DynamoDB y la pasarela real.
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
      ...withKey('publicKey', publicKey),
      environment: vars.PAYMENT_GATEWAY_ENVIRONMENT,
      eventsEnvironment: vars.PAYMENT_GATEWAY_EVENTS_ENVIRONMENT ?? vars.PAYMENT_GATEWAY_ENVIRONMENT,
      secrets,
    },
    ...(hasOriginVerify
      ? { originVerify: { ...withKey('secret', secret), ...withKey('secretParam', secretParam) } }
      : {}),
  };
}

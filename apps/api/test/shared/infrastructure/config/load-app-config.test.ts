import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { describe, expect, it } from '@jest/globals';

import { envSchema } from '../../../../src/shared/infrastructure/config/app-config.schema.js';
import { InvalidConfigError } from '../../../../src/shared/infrastructure/config/app-config.errors.js';
import { loadAppConfig } from '../../../../src/shared/infrastructure/config/load-app-config.js';

const LIVE_ENV = {
  PAYMENT_GATEWAY_MODE: 'live',
  PAYMENT_GATEWAY_BASE_URL: 'https://gateway.example.test/v1',
  PAYMENT_GATEWAY_PUBLIC_KEY: 'public-key-for-tests',
  PAYMENT_GATEWAY_PRIVATE_KEY: 'private-key-for-tests',
  PAYMENT_GATEWAY_INTEGRITY_SECRET: 'integrity-secret-for-tests',
  PAYMENT_GATEWAY_EVENTS_SECRET: 'events-secret-for-tests',
};

const AWS_ENV = { ADAPTERS: 'aws', AWS_REGION: 'us-east-2', TABLE_NAME: 'ladera-store-dev' };

function invalidVariables(env: Record<string, string | undefined>): readonly string[] {
  try {
    loadAppConfig(env);
  } catch (error) {
    if (error instanceof InvalidConfigError) return error.variables;
    throw error;
  }
  throw new Error('loadAppConfig accepted an invalid configuration');
}

describe('loadAppConfig', () => {
  it('defaults to local, memory and fake gateway', () => {
    expect(loadAppConfig({})).toEqual({
      stage: 'local',
      port: 3000,
      adapters: 'memory',
      aws: { region: 'us-east-1', tableName: 'ladera-store-local' },
      gateway: {
        mode: 'fake',
        environment: 'test',
        eventsEnvironment: 'test',
        secrets: {
          source: 'env',
          privateKey: 'fake-gateway-private-key',
          integritySecret: 'fake-gateway-integrity-secret',
          eventsSecret: 'fake-gateway-events-secret',
        },
      },
    });
  });

  it('ignores variables that are not part of the configuration', () => {
    expect(loadAppConfig({ PATH: '/usr/bin', HOME: '/home/someone' }).stage).toBe('local');
  });

  it('treats blank variables as not set', () => {
    const config = loadAppConfig({
      STAGE: '',
      ADAPTERS: '',
      DYNAMODB_ENDPOINT: '',
      PAYMENT_GATEWAY_MODE: '',
      PAYMENT_GATEWAY_BASE_URL: '',
      ORIGIN_VERIFY_SECRET: '',
    });

    expect(config).toEqual(loadAppConfig({}));
  });

  it('requires the gateway base URL in live mode', () => {
    expect(invalidVariables({ ...LIVE_ENV, PAYMENT_GATEWAY_BASE_URL: undefined })).toEqual([
      'PAYMENT_GATEWAY_BASE_URL',
    ]);
  });

  it('expects gateway events from the gateway environment unless another one is configured', () => {
    expect(loadAppConfig({ PAYMENT_GATEWAY_EVENTS_ENVIRONMENT: 'sandbox' }).gateway.eventsEnvironment).toBe(
      'sandbox',
    );
    expect(loadAppConfig({ PAYMENT_GATEWAY_EVENTS_ENVIRONMENT: '' }).gateway.eventsEnvironment).toBe('test');
  });

  it('accepts a live gateway with its URL and its secrets in the environment', () => {
    const config = loadAppConfig(LIVE_ENV);

    expect(config.gateway).toEqual({
      mode: 'live',
      baseUrl: 'https://gateway.example.test/v1',
      publicKey: 'public-key-for-tests',
      environment: 'test',
      eventsEnvironment: 'test',
      secrets: {
        source: 'env',
        privateKey: 'private-key-for-tests',
        integritySecret: 'integrity-secret-for-tests',
        eventsSecret: 'events-secret-for-tests',
      },
    });
  });

  it('requires every gateway secret in live mode when they come from the environment', () => {
    expect(
      invalidVariables({
        PAYMENT_GATEWAY_MODE: 'live',
        PAYMENT_GATEWAY_BASE_URL: LIVE_ENV.PAYMENT_GATEWAY_BASE_URL,
        PAYMENT_GATEWAY_PUBLIC_KEY: LIVE_ENV.PAYMENT_GATEWAY_PUBLIC_KEY,
      }),
    ).toEqual([
      'PAYMENT_GATEWAY_PRIVATE_KEY',
      'PAYMENT_GATEWAY_INTEGRITY_SECRET',
      'PAYMENT_GATEWAY_EVENTS_SECRET',
    ]);
  });

  it('requires the public key in live mode and names only the variable', () => {
    const withoutKey = { ...LIVE_ENV, PAYMENT_GATEWAY_PUBLIC_KEY: undefined };

    expect(invalidVariables(withoutKey)).toEqual(['PAYMENT_GATEWAY_PUBLIC_KEY']);
    expect(invalidVariables({ ...withoutKey, PAYMENT_GATEWAY_PUBLIC_KEY: '' })).toEqual([
      'PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
  });

  it('reads the public key, and in fake mode it is optional', () => {
    expect(loadAppConfig(LIVE_ENV).gateway.publicKey).toBe('public-key-for-tests');
    expect(loadAppConfig({ PAYMENT_GATEWAY_PUBLIC_KEY: 'public-key-for-tests' }).gateway).toMatchObject({
      mode: 'fake',
      publicKey: 'public-key-for-tests',
    });
    expect(loadAppConfig({}).gateway).not.toHaveProperty('publicKey');
  });

  it('keeps the public key out of the message of an invalid configuration', () => {
    expect(() => loadAppConfig({ ...LIVE_ENV, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadAppConfig({ ...LIVE_ENV, PORT: 'abc' })).not.toThrow(/public-key-for-tests/);
  });

  it('reads the gateway secrets from SSM parameter names', () => {
    const config = loadAppConfig({
      PAYMENT_GATEWAY_MODE: 'live',
      PAYMENT_GATEWAY_BASE_URL: LIVE_ENV.PAYMENT_GATEWAY_BASE_URL,
      PAYMENT_GATEWAY_PUBLIC_KEY: LIVE_ENV.PAYMENT_GATEWAY_PUBLIC_KEY,
      PAYMENT_GATEWAY_SECRETS_SOURCE: 'ssm',
      PAYMENT_GATEWAY_PRIVATE_KEY_PARAM: '/ladera/dev/gateway/private-key',
      PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM: '/ladera/dev/gateway/integrity-secret',
      PAYMENT_GATEWAY_EVENTS_SECRET_PARAM: '/ladera/dev/gateway/events-secret',
    });

    expect(config.gateway.secrets).toEqual({
      source: 'ssm',
      privateKeyParam: '/ladera/dev/gateway/private-key',
      integritySecretParam: '/ladera/dev/gateway/integrity-secret',
      eventsSecretParam: '/ladera/dev/gateway/events-secret',
    });
  });

  it('requires the SSM parameter names when the secrets source is ssm', () => {
    expect(invalidVariables({ PAYMENT_GATEWAY_SECRETS_SOURCE: 'ssm' })).toEqual([
      'PAYMENT_GATEWAY_PRIVATE_KEY_PARAM',
      'PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM',
      'PAYMENT_GATEWAY_EVENTS_SECRET_PARAM',
    ]);
  });

  it('requires the region and the table when the adapters are aws', () => {
    expect(invalidVariables({ ADAPTERS: 'aws' })).toEqual(['AWS_REGION', 'TABLE_NAME']);
  });

  it('reads the AWS settings and the optional DynamoDB endpoint', () => {
    const config = loadAppConfig({ ...AWS_ENV, DYNAMODB_ENDPOINT: 'http://localhost:8000' });

    expect(config.adapters).toBe('aws');
    expect(config.aws).toEqual({
      region: 'us-east-2',
      tableName: 'ladera-store-dev',
      dynamoDbEndpoint: 'http://localhost:8000',
    });
  });

  it('reads the stage, the port and the gateway environment', () => {
    const config = loadAppConfig({
      STAGE: 'prod',
      PORT: '8080',
      ...AWS_ENV,
      ...LIVE_ENV,
      PAYMENT_GATEWAY_ENVIRONMENT: 'prod',
    });

    expect(config).toMatchObject({
      stage: 'prod',
      port: 8080,
      gateway: { environment: 'prod', eventsEnvironment: 'prod' },
    });
  });

  it.each([['1'], ['3000'], ['65535']])('accepts the port %s', (port) => {
    expect(loadAppConfig({ PORT: port }).port).toBe(Number(port));
  });

  it.each([[''], ['abc'], ['0'], ['65536'], ['3000.5'], ['-1'], [' 3000'], ['3000abc'], ['1e3'], ['123456']])(
    'rejects the port "%s"',
    (port) => {
      expect(invalidVariables({ PORT: port })).toEqual(['PORT']);
    },
  );

  it.each([
    ['STAGE', 'staging'],
    ['ADAPTERS', 'dynamo'],
    ['PAYMENT_GATEWAY_MODE', 'sandbox'],
    ['PAYMENT_GATEWAY_ENVIRONMENT', 'staging'],
    ['PAYMENT_GATEWAY_SECRETS_SOURCE', 'vault'],
    ['DYNAMODB_ENDPOINT', 'not a url'],
    ['PAYMENT_GATEWAY_BASE_URL', 'ftp://gateway.example.test'],
  ])('rejects an invalid %s', (name, value) => {
    expect(invalidVariables({ [name]: value })).toEqual([name]);
  });

  it('refuses the fake gateway in the prod stage', () => {
    expect(invalidVariables({ STAGE: 'prod', ...AWS_ENV })).toEqual(['PAYMENT_GATEWAY_MODE']);
  });

  it('refuses the memory adapters in the prod stage, naming only the variable', () => {
    const env = { STAGE: 'prod', ...LIVE_ENV, PAYMENT_GATEWAY_ENVIRONMENT: 'prod' };

    expect(invalidVariables(env)).toEqual(['ADAPTERS']);
    expect(invalidVariables({ ...env, ADAPTERS: 'memory' })).toEqual(['ADAPTERS']);
    expect(() => loadAppConfig(env)).not.toThrow(/for-tests|memory/);
  });

  it('accepts the aws adapters in the prod stage', () => {
    const config = loadAppConfig({ STAGE: 'prod', ...AWS_ENV, ...LIVE_ENV });

    expect(config).toMatchObject({ stage: 'prod', adapters: 'aws', gateway: { mode: 'live' } });
  });

  it.each([['local'], ['dev']])('refuses the production gateway environment in the %s stage', (stage) => {
    expect(invalidVariables({ STAGE: stage, PAYMENT_GATEWAY_ENVIRONMENT: 'prod' })).toEqual([
      'PAYMENT_GATEWAY_ENVIRONMENT',
    ]);
  });

  it('reads the origin verification secret or the name of its parameter', () => {
    expect(loadAppConfig({ ORIGIN_VERIFY_SECRET: 'origin-secret-for-tests' }).originVerify).toEqual({
      secret: 'origin-secret-for-tests',
    });
    expect(loadAppConfig({ ORIGIN_VERIFY_SECRET_PARAM: '/ladera/dev/origin-verify' }).originVerify).toEqual({
      secretParam: '/ladera/dev/origin-verify',
    });
    expect(loadAppConfig({}).originVerify).toBeUndefined();
  });

  it('refuses both the origin verification secret and its parameter name', () => {
    expect(
      invalidVariables({ ORIGIN_VERIFY_SECRET: 'origin-secret-for-tests', ORIGIN_VERIFY_SECRET_PARAM: '/p' }),
    ).toEqual(['ORIGIN_VERIFY_SECRET', 'ORIGIN_VERIFY_SECRET_PARAM']);
  });

  it('lists invalid variable names without their values', () => {
    const env = {
      ...LIVE_ENV,
      STAGE: 'staging-with-a-secret-looking-value',
      PORT: 'port-99999-secret',
      PAYMENT_GATEWAY_ENVIRONMENT: 'not-an-environment',
    };

    let message = '';
    try {
      loadAppConfig(env);
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('STAGE');
    expect(message).toContain('PORT');
    expect(message).toContain('PAYMENT_GATEWAY_ENVIRONMENT');
    for (const value of Object.values(env)) expect(message).not.toContain(value);
    expect(message).not.toContain('for-tests');
  });

  it('keeps secrets out of the message of a cross-variable error', () => {
    const env = {
      ORIGIN_VERIFY_SECRET: 'origin-secret-for-tests',
      ORIGIN_VERIFY_SECRET_PARAM: '/ladera/param',
    };

    expect(() => loadAppConfig(env)).toThrow(/ORIGIN_VERIFY_SECRET/);
    expect(() => loadAppConfig(env)).not.toThrow(/for-tests|\/ladera\/param/);
  });
});

describe('.env.example', () => {
  const example = parseEnv(
    readFileSync(fileURLToPath(new URL('../../../../.env.example', import.meta.url)), 'utf8'),
  );

  it('declares every variable the configuration reads', () => {
    expect(Object.keys(example).sort()).toEqual(Object.keys(envSchema.shape).sort());
  });

  it('loads as the default configuration', () => {
    expect(loadAppConfig(example)).toMatchObject({
      stage: 'local',
      port: 3000,
      adapters: 'memory',
      gateway: { mode: 'fake', environment: 'test' },
    });
  });
});

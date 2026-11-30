import { describe, expect, it } from '@jest/globals';

import { buildFunctionEnvironment } from '../../src/constructs/function-environment.js';
import { TEST_GATEWAY_BASE_URL, TEST_GATEWAY_PUBLIC_KEY } from '../support/test-app.js';

const input = {
  stage: 'dev',
  tableName: 'ladera-store-dev',
  gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
  gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
  withOriginVerify: true,
} as const;

describe('function environment', () => {
  it('api gets every backend variable, with parameter names and no values', () => {
    expect(buildFunctionEnvironment(input)).toEqual({
      STAGE: 'dev',
      ADAPTERS: 'aws',
      TABLE_NAME: 'ladera-store-dev',
      PAYMENT_GATEWAY_MODE: 'live',
      PAYMENT_GATEWAY_BASE_URL: TEST_GATEWAY_BASE_URL,
      PAYMENT_GATEWAY_PUBLIC_KEY: TEST_GATEWAY_PUBLIC_KEY,
      PAYMENT_GATEWAY_ENVIRONMENT: 'test',
      PAYMENT_GATEWAY_SECRETS_SOURCE: 'ssm',
      PAYMENT_GATEWAY_PRIVATE_KEY_PARAM: '/ladera-store/dev/payment-gateway/private-key',
      PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM: '/ladera-store/dev/payment-gateway/integrity-secret',
      PAYMENT_GATEWAY_EVENTS_SECRET_PARAM: '/ladera-store/dev/payment-gateway/events-secret',
      ORIGIN_VERIFY_SECRET_PARAM: '/ladera-store/dev/origin-verify-secret',
      NODE_OPTIONS: '--enable-source-maps',
    });
  });

  it('reconcile and seed get no ORIGIN_VERIFY_SECRET_PARAM', () => {
    const environment = buildFunctionEnvironment({ ...input, withOriginVerify: false });

    expect(environment).not.toHaveProperty('ORIGIN_VERIFY_SECRET_PARAM');
    expect(Object.keys(environment)).toHaveLength(12);
  });

  it('gives every function the gateway public key, which is not a secret', () => {
    for (const withOriginVerify of [true, false]) {
      expect(buildFunctionEnvironment({ ...input, withOriginVerify }).PAYMENT_GATEWAY_PUBLIC_KEY).toBe(
        TEST_GATEWAY_PUBLIC_KEY,
      );
    }
  });

  it('never sets AWS_REGION', () => {
    expect(buildFunctionEnvironment(input)).not.toHaveProperty('AWS_REGION');
    expect(buildFunctionEnvironment({ ...input, withOriginVerify: false })).not.toHaveProperty('AWS_REGION');
  });

  it('the gateway environment is always test, also in prod', () => {
    const environment = buildFunctionEnvironment({ ...input, stage: 'prod' });

    expect(environment.PAYMENT_GATEWAY_ENVIRONMENT).toBe('test');
    expect(environment.STAGE).toBe('prod');
    expect(environment.PAYMENT_GATEWAY_PRIVATE_KEY_PARAM).toBe(
      '/ladera-store/prod/payment-gateway/private-key',
    );
  });
});

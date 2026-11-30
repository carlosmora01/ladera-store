import { isAbsolute, resolve } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { DeployConfigError, loadDeployConfig } from '../../src/config/deploy-config.js';
import {
  TEST_ACCOUNT,
  TEST_ALERT_EMAIL,
  TEST_CUSTOM_DOMAIN,
  TEST_DOMAIN,
  TEST_GATEWAY_BASE_URL,
  TEST_GATEWAY_PUBLIC_KEY,
  TEST_GATEWAY_ORIGIN,
  TEST_HOSTED_ZONE_ID,
  TEST_IMMUTABLE_SUBJECT_PREFIX,
  TEST_REPOSITORY,
  TEST_SUBJECT_PREFIX,
} from '../support/test-app.js';

const INFRA_ROOT = resolve('workspace', 'ladera-store', 'infra');
const options = { infraRoot: INFRA_ROOT };

const bootstrapEnv = {
  DEPLOY_TARGET: 'bootstrap',
  AWS_ACCOUNT_ID: TEST_ACCOUNT,
  ALERT_EMAIL: TEST_ALERT_EMAIL,
  GITHUB_REPOSITORY: TEST_REPOSITORY,
};
const stageEnv = {
  DEPLOY_TARGET: 'dev',
  AWS_ACCOUNT_ID: TEST_ACCOUNT,
  ALERT_EMAIL: TEST_ALERT_EMAIL,
  PAYMENT_GATEWAY_BASE_URL: TEST_GATEWAY_BASE_URL,
  PAYMENT_GATEWAY_PUBLIC_KEY: TEST_GATEWAY_PUBLIC_KEY,
};

// Captura el error para poder revisar su mensaje y sus variables.
function failureOf(env: Record<string, string | undefined>): DeployConfigError {
  try {
    loadDeployConfig(env, options);
  } catch (error) {
    if (error instanceof DeployConfigError) return error;
    throw error;
  }
  throw new Error('loadDeployConfig did not fail');
}

describe('loadDeployConfig', () => {
  it('requires DEPLOY_TARGET and rejects unknown targets', () => {
    expect(failureOf({ ...stageEnv, DEPLOY_TARGET: undefined }).variables).toEqual(['DEPLOY_TARGET']);
    expect(failureOf({ ...stageEnv, DEPLOY_TARGET: 'staging' }).variables).toEqual(['DEPLOY_TARGET']);
  });

  it('bootstrap needs AWS_ACCOUNT_ID, GITHUB_REPOSITORY and ALERT_EMAIL', () => {
    const error = failureOf({ DEPLOY_TARGET: 'bootstrap' });

    expect(error.variables).toEqual(['AWS_ACCOUNT_ID', 'ALERT_EMAIL', 'GITHUB_REPOSITORY']);
    for (const name of ['AWS_ACCOUNT_ID', 'GITHUB_REPOSITORY', 'ALERT_EMAIL']) {
      expect(error.message).toContain(name);
    }
  });

  it('bootstrap defaults to the dev environment and a 5 USD budget', () => {
    expect(loadDeployConfig(bootstrapEnv, options)).toEqual({
      target: 'bootstrap',
      account: TEST_ACCOUNT,
      alertEmail: TEST_ALERT_EMAIL,
      githubRepository: TEST_REPOSITORY,
      oidcSubjectPrefix: TEST_SUBJECT_PREFIX,
      deployEnvironments: ['dev'],
      monthlyBudgetUsd: 5,
    });
  });

  it('GITHUB_OIDC_SUBJECT_PREFIX defaults to the classic repo prefix and accepts the immutable one', () => {
    expect(loadDeployConfig(bootstrapEnv, options)).toMatchObject({ oidcSubjectPrefix: TEST_SUBJECT_PREFIX });
    expect(loadDeployConfig({ ...bootstrapEnv, GITHUB_OIDC_SUBJECT_PREFIX: '  ' }, options)).toMatchObject({
      oidcSubjectPrefix: TEST_SUBJECT_PREFIX,
    });
    expect(
      loadDeployConfig(
        { ...bootstrapEnv, GITHUB_OIDC_SUBJECT_PREFIX: TEST_IMMUTABLE_SUBJECT_PREFIX },
        options,
      ),
    ).toMatchObject({ oidcSubjectPrefix: TEST_IMMUTABLE_SUBJECT_PREFIX });
    expect(
      loadDeployConfig({ ...bootstrapEnv, GITHUB_OIDC_SUBJECT_PREFIX: TEST_SUBJECT_PREFIX }, options),
    ).toMatchObject({ oidcSubjectPrefix: TEST_SUBJECT_PREFIX });
  });

  it('rejects an invalid GITHUB_OIDC_SUBJECT_PREFIX, naming the variable and never the value', () => {
    const invalid = [
      'repo:*',
      'repo:example-owner/*',
      'repo:example-owner/ladera-store*',
      'example-owner/ladera-store',
      'repo:example-owner/ladera-store:environment:dev',
      'repo:example owner/ladera-store',
      'repo:example-owner@abc/ladera-store',
      'repo:example-owner@123/ladera-store@',
      'repo:/ladera-store',
      'repo:example-owner/',
      'repo:example-owner@123/ladera-store@456/extra',
    ];
    for (const value of invalid) {
      const error = failureOf({ ...bootstrapEnv, GITHUB_OIDC_SUBJECT_PREFIX: value });

      expect(error.variables).toEqual(['GITHUB_OIDC_SUBJECT_PREFIX']);
      expect(error.message).toContain('GITHUB_OIDC_SUBJECT_PREFIX');
      expect(error.message).not.toContain(value);
    }
  });

  it('a stage target ignores GITHUB_OIDC_SUBJECT_PREFIX', () => {
    expect(
      loadDeployConfig({ ...stageEnv, GITHUB_OIDC_SUBJECT_PREFIX: 'not valid' }, options),
    ).not.toHaveProperty('oidcSubjectPrefix');
  });

  it('DEPLOY_ENVIRONMENTS accepts dev,prod and rejects others', () => {
    const accepted = loadDeployConfig({ ...bootstrapEnv, DEPLOY_ENVIRONMENTS: 'dev, prod' }, options);
    expect(accepted).toMatchObject({ deployEnvironments: ['dev', 'prod'] });

    for (const value of ['staging', 'dev,qa', 'dev,,prod', ',']) {
      expect(failureOf({ ...bootstrapEnv, DEPLOY_ENVIRONMENTS: value }).variables).toEqual([
        'DEPLOY_ENVIRONMENTS',
      ]);
    }
  });

  it('accepts a positive integer budget and rejects anything else', () => {
    expect(loadDeployConfig({ ...bootstrapEnv, MONTHLY_BUDGET_USD: '20' }, options)).toMatchObject({
      monthlyBudgetUsd: 20,
    });
    for (const value of ['0', '-3', '2.5', 'five', '5 USD']) {
      expect(failureOf({ ...bootstrapEnv, MONTHLY_BUDGET_USD: value }).variables).toEqual([
        'MONTHLY_BUDGET_USD',
      ]);
    }
  });

  it('rejects a repository that is not an exact owner/repo', () => {
    for (const value of ['example-owner', 'example-owner/*', '*/ladera-store', 'a/b/c', 'owner/repo name']) {
      expect(failureOf({ ...bootstrapEnv, GITHUB_REPOSITORY: value }).variables).toEqual([
        'GITHUB_REPOSITORY',
      ]);
    }
  });

  it('a stage needs PAYMENT_GATEWAY_BASE_URL and derives its origin', () => {
    expect(failureOf({ ...stageEnv, PAYMENT_GATEWAY_BASE_URL: undefined }).variables).toEqual([
      'PAYMENT_GATEWAY_BASE_URL',
    ]);

    expect(loadDeployConfig(stageEnv, options)).toMatchObject({
      target: 'dev',
      account: TEST_ACCOUNT,
      alertEmail: TEST_ALERT_EMAIL,
      gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
      gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
      gatewayOrigin: TEST_GATEWAY_ORIGIN,
    });
    expect(loadDeployConfig({ ...stageEnv, DEPLOY_TARGET: 'prod' }, options).target).toBe('prod');
  });

  it('rejects a gateway URL that is http, has credentials, a query or a fragment', () => {
    const invalid = [
      'http://api.payment-gateway.example/v1',
      'https://user:pass@api.payment-gateway.example/v1',
      'https://user@api.payment-gateway.example/v1',
      'https://api.payment-gateway.example/v1?key=1',
      'https://api.payment-gateway.example/v1?',
      'https://api.payment-gateway.example/v1#frag',
      'api.payment-gateway.example/v1',
      'not a url',
    ];
    for (const value of invalid) {
      expect(failureOf({ ...stageEnv, PAYMENT_GATEWAY_BASE_URL: value }).variables).toEqual([
        'PAYMENT_GATEWAY_BASE_URL',
      ]);
    }
  });

  it('rejects a gateway host with a semicolon, naming the variable and never the value', () => {
    // El analizador URL acepta ';' en el host.
    for (const value of ['https://a;script-src.example/v1', 'https://a;b.example']) {
      const error = failureOf({ ...stageEnv, PAYMENT_GATEWAY_BASE_URL: value });

      expect(error.variables).toEqual(['PAYMENT_GATEWAY_BASE_URL']);
      expect(error.message).toContain('PAYMENT_GATEWAY_BASE_URL');
      expect(error.message).not.toContain('script-src');
      expect(error.message).not.toContain('b.example');
    }
  });

  it('requires PAYMENT_GATEWAY_PUBLIC_KEY for stages, 1 to 256 characters without spaces', () => {
    expect(failureOf({ ...stageEnv, PAYMENT_GATEWAY_PUBLIC_KEY: undefined }).variables).toEqual([
      'PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    expect(failureOf({ ...stageEnv, PAYMENT_GATEWAY_PUBLIC_KEY: '   ' }).variables).toEqual([
      'PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    for (const value of ['has a space', 'tab\tinside', 'line\nbreak', 'x'.repeat(257)]) {
      const error = failureOf({ ...stageEnv, PAYMENT_GATEWAY_PUBLIC_KEY: value });

      expect(error.variables).toEqual(['PAYMENT_GATEWAY_PUBLIC_KEY']);
      expect(error.message).not.toContain(value);
    }
    expect(
      loadDeployConfig({ ...stageEnv, PAYMENT_GATEWAY_PUBLIC_KEY: 'x'.repeat(256) }, options),
    ).toMatchObject({ gatewayPublicKey: 'x'.repeat(256) });
  });

  it('bootstrap does not need PAYMENT_GATEWAY_PUBLIC_KEY', () => {
    expect(
      loadDeployConfig({ ...bootstrapEnv, PAYMENT_GATEWAY_PUBLIC_KEY: undefined }, options),
    ).toMatchObject({
      target: 'bootstrap',
    });
  });

  it('rejects an account id that is not 12 digits', () => {
    for (const value of ['12345678901', '1234567890123', 'abcdefghijkl', '1234 5678 9012']) {
      expect(failureOf({ ...stageEnv, AWS_ACCOUNT_ID: value }).variables).toEqual(['AWS_ACCOUNT_ID']);
    }
  });

  it('rejects an alert email without a domain', () => {
    for (const value of ['alerts', 'alerts@', '@example.com', 'alerts@example', 'a b@example.com']) {
      expect(failureOf({ ...stageEnv, ALERT_EMAIL: value }).variables).toEqual(['ALERT_EMAIL']);
    }
  });

  it('lambda assets default to apps/api/dist next to infra', () => {
    const config = loadDeployConfig(stageEnv, options);

    expect(config).toMatchObject({ lambdaAssetsDir: resolve(INFRA_ROOT, '..', 'apps', 'api', 'dist') });
    if (config.target === 'bootstrap') throw new Error('expected a stage config');
    expect(isAbsolute(config.lambdaAssetsDir)).toBe(true);
  });

  it('resolves LAMBDA_ASSETS_DIR relative to infra', () => {
    const config = loadDeployConfig(
      { ...stageEnv, LAMBDA_ASSETS_DIR: 'test/fixtures/lambda-assets' },
      options,
    );

    expect(config).toMatchObject({
      lambdaAssetsDir: resolve(INFRA_ROOT, 'test', 'fixtures', 'lambda-assets'),
    });
  });

  it('accepts DOMAIN_NAME with HOSTED_ZONE_ID and rejects either alone', () => {
    const both = { ...stageEnv, DOMAIN_NAME: TEST_DOMAIN, HOSTED_ZONE_ID: TEST_HOSTED_ZONE_ID };

    expect(loadDeployConfig(both, options)).toMatchObject({ customDomain: TEST_CUSTOM_DOMAIN });
    expect(loadDeployConfig(stageEnv, options)).toMatchObject({ customDomain: undefined });
    expect(loadDeployConfig({ ...both, DOMAIN_NAME: '  ', HOSTED_ZONE_ID: '' }, options)).toMatchObject({
      customDomain: undefined,
    });
    for (const alone of [
      { ...stageEnv, DOMAIN_NAME: TEST_DOMAIN },
      { ...stageEnv, HOSTED_ZONE_ID: TEST_HOSTED_ZONE_ID },
    ]) {
      const error = failureOf(alone);

      expect(error.variables).toEqual(['DOMAIN_NAME', 'HOSTED_ZONE_ID']);
      expect(error.message).toContain('DOMAIN_NAME');
      expect(error.message).toContain('HOSTED_ZONE_ID');
    }
  });

  it('rejects a domain with uppercase, a scheme or a trailing dot', () => {
    const invalid = [
      'Example.com',
      'https://example.com',
      'example.com.',
      'example.com/path',
      'example',
      'exa mple.com',
      '-example.com',
      'example-.com',
      'example..com',
      '.example.com',
      'www.example.com',
      `${'a'.repeat(64)}.com`,
    ];
    for (const value of invalid) {
      const error = failureOf({ ...stageEnv, DOMAIN_NAME: value, HOSTED_ZONE_ID: TEST_HOSTED_ZONE_ID });

      expect(error.variables).toEqual(['DOMAIN_NAME']);
      expect(error.message).not.toContain(value);
    }
    for (const value of ['z0000000000example', 'Z', '/hostedzone/Z0000000000EXAMPLE', 'Z000 0']) {
      expect(failureOf({ ...stageEnv, DOMAIN_NAME: TEST_DOMAIN, HOSTED_ZONE_ID: value }).variables).toEqual([
        'HOSTED_ZONE_ID',
      ]);
    }
    expect(
      loadDeployConfig(
        { ...stageEnv, DOMAIN_NAME: 'tienda.example.co', HOSTED_ZONE_ID: 'Z1' + 'A'.repeat(30) },
        options,
      ),
    ).toMatchObject({ customDomain: { domainName: 'tienda.example.co' } });
  });

  it('collects every problem in one error', () => {
    const error = failureOf({ DEPLOY_TARGET: 'dev', AWS_ACCOUNT_ID: 'abc' });

    expect(error.variables).toEqual([
      'AWS_ACCOUNT_ID',
      'ALERT_EMAIL',
      'PAYMENT_GATEWAY_BASE_URL',
      'PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
  });

  it('never puts a value in the error message', () => {
    const error = failureOf({
      ...stageEnv,
      PAYMENT_GATEWAY_BASE_URL: 'http://value-that-must-not-leak.example',
      AWS_ACCOUNT_ID: 'value-that-must-not-leak',
      ALERT_EMAIL: 'value-that-must-not-leak',
    });

    expect(error.message).not.toContain('value-that-must-not-leak');
    expect(error.message).toContain('PAYMENT_GATEWAY_BASE_URL');
  });
});

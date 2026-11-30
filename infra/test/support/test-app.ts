import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { App, Stack } from 'aws-cdk-lib';

import type {
  BootstrapDeployConfig,
  CustomDomain,
  StageDeployConfig,
} from '../../src/config/deploy-config.js';
import { REGION } from '../../src/config/names.js';

// Valores evidentemente de ejemplo: nada de esto es real.
export const TEST_ACCOUNT = '123456789012';
export const TEST_ALERT_EMAIL = 'alerts@example.com';
export const TEST_REPOSITORY = 'example-owner/ladera-store';
export const TEST_SUBJECT_PREFIX = `repo:${TEST_REPOSITORY}`;
export const TEST_IMMUTABLE_SUBJECT_PREFIX = 'repo:example-owner@123456/ladera-store@7654321';
export const TEST_GATEWAY_BASE_URL = 'https://api.payment-gateway.example/v1';
export const TEST_GATEWAY_PUBLIC_KEY = 'example-public-key';
export const TEST_GATEWAY_ORIGIN = 'https://api.payment-gateway.example';
export const TEST_DOMAIN = 'example.com';
export const TEST_HOSTED_ZONE_ID = 'Z0000000000EXAMPLE';
export const TEST_CUSTOM_DOMAIN: CustomDomain = {
  domainName: TEST_DOMAIN,
  hostedZoneId: TEST_HOSTED_ZONE_ID,
};

/** Carpeta con los paquetes de mentira de las tres funciones (ruta absoluta). */
export const STUB_ASSETS_DIR = fileURLToPath(new URL('../fixtures/lambda-assets', import.meta.url));

// El bloque `context` de cdk.json: las pruebas sintetizan con las mismas banderas que el despliegue real.
function readCdkContext(): Record<string, unknown> {
  const text = readFileSync(fileURLToPath(new URL('../../cdk.json', import.meta.url)), 'utf8');
  const parsed: unknown = JSON.parse(text);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'context' in parsed &&
    typeof parsed.context === 'object' &&
    parsed.context !== null
  ) {
    return { ...parsed.context };
  }
  throw new Error('infra/cdk.json has no "context" block');
}

export function newTestApp(): App {
  return new App({ context: readCdkContext() });
}

export function newTestStack(app: App = newTestApp(), id = 'TestStack'): Stack {
  return new Stack(app, id, { env: { account: TEST_ACCOUNT, region: REGION } });
}

export function testStageConfig(overrides: Partial<StageDeployConfig> = {}): StageDeployConfig {
  return {
    target: 'dev',
    account: TEST_ACCOUNT,
    alertEmail: TEST_ALERT_EMAIL,
    gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
    gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
    gatewayOrigin: TEST_GATEWAY_ORIGIN,
    lambdaAssetsDir: STUB_ASSETS_DIR,
    customDomain: undefined,
    ...overrides,
  };
}

export function testBootstrapConfig(overrides: Partial<BootstrapDeployConfig> = {}): BootstrapDeployConfig {
  return {
    target: 'bootstrap',
    account: TEST_ACCOUNT,
    alertEmail: TEST_ALERT_EMAIL,
    githubRepository: TEST_REPOSITORY,
    oidcSubjectPrefix: TEST_SUBJECT_PREFIX,
    deployEnvironments: ['dev'],
    monthlyBudgetUsd: 5,
    ...overrides,
  };
}

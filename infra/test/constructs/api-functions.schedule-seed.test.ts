import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FileSystem } from 'aws-cdk-lib';
import { Match } from 'aws-cdk-lib/assertions';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { resourceName } from '../../src/config/names.js';
import {
  buildApiFunctionsFixture,
  resolveToken,
  type ApiFunctionsFixture,
} from '../support/api-functions-fixture.js';
import { resourcesOfType } from '../support/template-queries.js';
import { STUB_ASSETS_DIR } from '../support/test-app.js';

let dev: ApiFunctionsFixture;
const tempDirs: string[] = [];

beforeAll(() => {
  dev = buildApiFunctionsFixture('dev');
});

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

// Copia de los paquetes de mentira con otro contenido en el paquete de la siembra.
function copyAssetsWithSeed(seedSource: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ladera-assets-'));
  tempDirs.push(dir);
  cpSync(STUB_ASSETS_DIR, dir, { recursive: true });
  writeFileSync(join(dir, 'seed', 'index.mjs'), seedSource);
  return dir;
}

function fingerprintOf(assetsDir: string): unknown {
  const fixture = buildApiFunctionsFixture('dev', assetsDir);
  const [seed] = resourcesOfType(fixture.template, 'Custom::CatalogSeed');
  return seed?.properties.BundleFingerprint;
}

describe('api functions schedule and seed', () => {
  it('schedules reconcile every 5 minutes without retries', () => {
    dev.template.hasResourceProperties('AWS::Scheduler::Schedule', {
      Name: resourceName('dev', 'reconcile'),
      ScheduleExpression: 'rate(5 minutes)',
      FlexibleTimeWindow: { Mode: 'OFF' },
      Target: Match.objectLike({
        Arn: resolveToken(dev, dev.functions.reconcileFunction.functionArn),
        RetryPolicy: { MaximumRetryAttempts: 0 },
      }),
    });
    dev.template.resourceCountIs('AWS::Scheduler::Schedule', 1);
    dev.template.resourceCountIs('AWS::Lambda::EventInvokeConfig', 1);
    dev.template.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
      FunctionName: resolveToken(dev, dev.functions.reconcileFunction.functionName),
      MaximumRetryAttempts: 0,
    });
  });

  it('seeds through Custom::CatalogSeed with TableName and BundleFingerprint', () => {
    const seeds = resourcesOfType(dev.template, 'Custom::CatalogSeed');

    expect(seeds).toHaveLength(1);
    expect(seeds[0]?.properties).toMatchObject({
      TableName: resolveToken(dev, dev.table.tableName),
      BundleFingerprint: FileSystem.fingerprint(join(STUB_ASSETS_DIR, 'seed')),
    });
    // El Provider invoca a la función `seed`.
    dev.template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: { USER_ON_EVENT_FUNCTION_ARN: resolveToken(dev, dev.functions.seedFunction.functionArn) },
      },
    });
  });

  it('the fingerprint changes when the seed bundle changes', () => {
    const first = fingerprintOf(copyAssetsWithSeed('export const handler = async () => ({ version: 1 });\n'));
    const same = fingerprintOf(copyAssetsWithSeed('export const handler = async () => ({ version: 1 });\n'));
    const changed = fingerprintOf(
      copyAssetsWithSeed('export const handler = async () => ({ version: 2 });\n'),
    );

    expect(typeof first).toBe('string');
    expect(same).toBe(first);
    expect(changed).not.toBe(first);
  });
});

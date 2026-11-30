import { Match } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { FUNCTION_PARTS, functionName } from '../../src/config/names.js';
import { buildFunctionEnvironment } from '../../src/constructs/function-environment.js';
import {
  buildApiFunctionsFixture,
  resolveToken,
  type ApiFunctionsFixture,
} from '../support/api-functions-fixture.js';
import { resourcesOfType } from '../support/template-queries.js';
import { TEST_GATEWAY_BASE_URL, TEST_GATEWAY_PUBLIC_KEY } from '../support/test-app.js';

let dev: ApiFunctionsFixture;
let prod: ApiFunctionsFixture;

beforeAll(() => {
  dev = buildApiFunctionsFixture('dev');
  prod = buildApiFunctionsFixture('prod');
});

describe('api functions', () => {
  it('creates the three functions on nodejs24.x, arm64, 512 MB with index.handler', () => {
    for (const part of FUNCTION_PARTS) {
      dev.template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: functionName('dev', part),
        Runtime: 'nodejs24.x',
        Architectures: ['arm64'],
        MemorySize: 512,
        Handler: 'index.handler',
      });
    }
  });

  it('uses 25 s, 4 min and 1 min timeouts', () => {
    const timeouts = { api: 25, reconcile: 240, seed: 60 };

    for (const part of FUNCTION_PARTS) {
      dev.template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: functionName('dev', part),
        Timeout: timeouts[part],
      });
    }
  });

  it('never reserves concurrency', () => {
    const functions = resourcesOfType(dev.template, 'AWS::Lambda::Function');

    expect(functions.length).toBeGreaterThanOrEqual(FUNCTION_PARTS.length);
    for (const fn of functions) {
      expect(fn.properties).not.toHaveProperty('ReservedConcurrentExecutions');
    }
  });

  it('passes each function its environment', () => {
    const tableRef = resolveToken(dev, dev.table.tableName);

    for (const part of FUNCTION_PARTS) {
      const expected = {
        ...buildFunctionEnvironment({
          stage: 'dev',
          tableName: 'replaced-below',
          gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
          gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
          withOriginVerify: part === 'api',
        }),
        TABLE_NAME: tableRef,
      };

      dev.template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: functionName('dev', part),
        Environment: { Variables: Match.objectEquals(expected) },
      });
    }
  });

  it('log groups keep 14 days in dev and 30 in prod and go away with the stack', () => {
    const cases = [
      { fixture: dev, stage: 'dev', days: 14 },
      { fixture: prod, stage: 'prod', days: 30 },
    ] as const;

    for (const { fixture, stage, days } of cases) {
      const groups = resourcesOfType(fixture.template, 'AWS::Logs::LogGroup');
      const named = groups.map((group) => group.properties.LogGroupName).filter((name) => name !== undefined);

      // Las tres funciones y la del Provider de la siembra.
      expect(groups).toHaveLength(FUNCTION_PARTS.length + 1);
      expect([...named].sort()).toEqual(
        FUNCTION_PARTS.map((part) => `/aws/lambda/${functionName(stage, part)}`),
      );
      for (const group of groups) {
        expect(group.properties.RetentionInDays).toBe(days);
        expect(group).toMatchObject({ deletionPolicy: 'Delete', updateReplacePolicy: 'Delete' });
      }
      for (const part of FUNCTION_PARTS) {
        fixture.template.hasResourceProperties('AWS::Lambda::Function', {
          FunctionName: functionName(stage, part),
          LoggingConfig: { LogGroup: resolveToken(fixture, fixture.functions.logGroups[part].logGroupName) },
        });
      }
    }
  });
});

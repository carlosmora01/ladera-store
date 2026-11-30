import { isDeepStrictEqual } from 'node:util';

import type { Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { AttributeType, Table } from 'aws-cdk-lib/aws-dynamodb';
import type { Function as LambdaFunction } from 'aws-cdk-lib/aws-lambda';

import { ApiFunctions } from '../../src/constructs/api-functions.construct.js';
import { resolveLambdaAssets } from '../../src/config/lambda-assets.js';
import type { FunctionPart, Stage } from '../../src/config/names.js';
import { STAGE_SETTINGS } from '../../src/config/stage-settings.js';
import { iamStatements, type IamStatement } from './template-queries.js';
import { newTestStack, STUB_ASSETS_DIR, TEST_GATEWAY_BASE_URL, TEST_GATEWAY_PUBLIC_KEY } from './test-app.js';

export interface ApiFunctionsFixture {
  readonly stack: Stack;
  readonly table: Table;
  readonly functions: ApiFunctions;
  readonly template: Template;
}

/** Pila de prueba con una tabla propia y las tres funciones. */
export function buildApiFunctionsFixture(
  stage: Stage = 'dev',
  assetsDir = STUB_ASSETS_DIR,
): ApiFunctionsFixture {
  const stack = newTestStack();
  const table = new Table(stack, 'Table', { partitionKey: { name: 'PK', type: AttributeType.STRING } });
  const functions = new ApiFunctions(stack, 'Functions', {
    stage,
    settings: STAGE_SETTINGS[stage],
    table,
    gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
    gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
    assets: resolveLambdaAssets(assetsDir),
  });
  return { stack, table, functions, template: Template.fromStack(stack) };
}

/** Sentencias de IAM que se adjuntan al rol de una función. */
export function statementsOfFunction(fixture: ApiFunctionsFixture, fn: LambdaFunction): IamStatement[] {
  const roleName = fn.role?.roleName;
  if (roleName === undefined) throw new Error('the function has no role');
  const roleRef = fixture.stack.resolve(roleName) as unknown;
  return iamStatements(fixture.template).filter((statement) =>
    statement.roles.some((role) => isDeepStrictEqual(role, roleRef)),
  );
}

/** La función de cada parte. */
export function functionOfPart(fixture: ApiFunctionsFixture, part: FunctionPart): LambdaFunction {
  const { apiFunction, reconcileFunction, seedFunction } = fixture.functions;
  return { api: apiFunction, reconcile: reconcileFunction, seed: seedFunction }[part];
}

/** Resuelve un token de CDK al valor que queda en la plantilla. */
export function resolveToken(fixture: ApiFunctionsFixture, value: unknown): unknown {
  return fixture.stack.resolve(value) as unknown;
}

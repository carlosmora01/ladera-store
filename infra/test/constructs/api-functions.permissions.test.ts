import { beforeAll, describe, expect, it } from '@jest/globals';

import { FUNCTION_PARTS, GSI1, parameterNames } from '../../src/config/names.js';
import {
  buildApiFunctionsFixture,
  functionOfPart,
  resolveToken,
  statementsOfFunction,
  type ApiFunctionsFixture,
} from '../support/api-functions-fixture.js';
import { iamStatements, resourcesOfType, type IamStatement } from '../support/template-queries.js';

const TABLE_READ_WRITE = [
  'dynamodb:BatchGetItem',
  'dynamodb:ConditionCheckItem',
  'dynamodb:GetItem',
  'dynamodb:PutItem',
  'dynamodb:Query',
  'dynamodb:UpdateItem',
];
const TABLE_SEED = ['dynamodb:BatchGetItem', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'];
const SSM_READ = ['ssm:GetParameter', 'ssm:GetParameters'];

const BASIC_EXECUTION_POLICY = {
  'Fn::Join': [
    '',
    ['arn:', { Ref: 'AWS::Partition' }, ':iam::aws:policy/service-role/AWSLambdaBasicExecutionRole'],
  ],
};

const ssmArn = (parameter: string): string => `arn:aws:ssm:us-east-1:123456789012:parameter${parameter}`;

let dev: ApiFunctionsFixture;
let prod: ApiFunctionsFixture;

beforeAll(() => {
  dev = buildApiFunctionsFixture('dev');
  prod = buildApiFunctionsFixture('prod');
});

function statementsWith(prefix: string, part: (typeof FUNCTION_PARTS)[number]): IamStatement[] {
  return statementsOfFunction(dev, functionOfPart(dev, part)).filter((statement) =>
    statement.actions.some((action) => action.startsWith(prefix)),
  );
}

describe('api functions permissions', () => {
  it('api reads and writes only its table and GSI1', () => {
    const tableArn = resolveToken(dev, dev.table.tableArn);
    const indexArn = resolveToken(dev, `${dev.table.tableArn}/index/${GSI1}`);
    const cases = [
      { part: 'api', actions: TABLE_READ_WRITE, resources: [tableArn, indexArn] },
      { part: 'reconcile', actions: TABLE_READ_WRITE, resources: [tableArn, indexArn] },
      { part: 'seed', actions: TABLE_SEED, resources: [tableArn] },
    ] as const;

    for (const { part, actions, resources } of cases) {
      const statements = statementsWith('dynamodb:', part);

      expect(statements).toHaveLength(1);
      expect(statements[0]?.effect).toBe('Allow');
      expect([...(statements[0]?.actions ?? [])].sort()).toEqual(actions);
      expect(statements[0]?.resources).toHaveLength(resources.length);
      expect(statements[0]?.resources).toEqual(expect.arrayContaining([...resources]));
    }
  });

  it('no policy grants dynamodb:Scan, dynamodb:DeleteItem or dynamodb:*', () => {
    const forbidden = ['dynamodb:Scan', 'dynamodb:DeleteItem', 'dynamodb:*', '*'];

    for (const fixture of [dev, prod]) {
      const granted = iamStatements(fixture.template).flatMap((statement) => statement.actions);

      expect(granted.length).toBeGreaterThan(0);
      for (const action of forbidden) expect(granted).not.toContain(action);
      expect(granted.filter((action) => action.includes('*'))).toEqual([]);
    }
  });

  it('no inline statement uses a wildcard resource and roles attach only the basic execution policy', () => {
    for (const fixture of [dev, prod]) {
      const resources = iamStatements(fixture.template).flatMap((statement) => statement.resources);

      expect(resources.length).toBeGreaterThan(0);
      expect(resources).not.toContain('*');

      // Tres funciones y la del Provider de la siembra; el rol del programador no lleva ninguna.
      const attached = resourcesOfType(fixture.template, 'AWS::IAM::Role')
        .map((role) => role.properties.ManagedPolicyArns)
        .filter((arns) => arns !== undefined);
      expect(attached).toHaveLength(FUNCTION_PARTS.length + 1);
      for (const arns of attached) expect(arns).toEqual([BASIC_EXECUTION_POLICY]);
    }
  });

  it('api reads the four parameters, reconcile the three gateway ones and seed none', () => {
    const names = parameterNames('dev');
    const gateway = [names.privateKey, names.integritySecret, names.eventsSecret].map(ssmArn);
    const cases = [
      { part: 'api', resources: [...gateway, ssmArn(names.originVerifySecret)] },
      { part: 'reconcile', resources: gateway },
    ] as const;

    for (const { part, resources } of cases) {
      const statements = statementsWith('ssm:', part);

      expect(statements).toHaveLength(1);
      expect(statements[0]?.effect).toBe('Allow');
      expect([...(statements[0]?.actions ?? [])].sort()).toEqual(SSM_READ);
      expect(statements[0]?.resources).toHaveLength(resources.length);
      expect(statements[0]?.resources).toEqual(expect.arrayContaining([...resources]));
    }
    expect(statementsWith('ssm:', 'seed')).toEqual([]);
  });
});

import { isDeepStrictEqual } from 'node:util';

import { Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { resolveLambdaAssets } from '../../src/config/lambda-assets.js';
import {
  FUNCTION_PARTS,
  GSI1,
  OUTPUTS,
  REGION,
  functionName,
  stackName,
  type FunctionPart,
} from '../../src/config/names.js';
import { STAGE_SETTINGS } from '../../src/config/stage-settings.js';
import { ApiStack } from '../../src/stacks/api.stack.js';
import { DataStack } from '../../src/stacks/data.stack.js';
import { iamStatements, resourcesOfType } from '../support/template-queries.js';
import {
  STUB_ASSETS_DIR,
  TEST_ACCOUNT,
  TEST_ALERT_EMAIL,
  TEST_GATEWAY_BASE_URL,
  TEST_GATEWAY_PUBLIC_KEY,
  newTestApp,
} from '../support/test-app.js';

const env = { account: TEST_ACCOUNT, region: REGION };

let template: Template;

beforeAll(() => {
  const app = newTestApp();
  const data = new DataStack(app, 'Data', {
    env,
    stackName: stackName('dev', 'data'),
    stage: 'dev',
    settings: STAGE_SETTINGS.dev,
  });
  const api = new ApiStack(app, 'Api', {
    env,
    stackName: stackName('dev', 'api'),
    stage: 'dev',
    settings: STAGE_SETTINGS.dev,
    table: data.table,
    gatewayBaseUrl: TEST_GATEWAY_BASE_URL,
    gatewayPublicKey: TEST_GATEWAY_PUBLIC_KEY,
    alertEmail: TEST_ALERT_EMAIL,
    assets: resolveLambdaAssets(STUB_ASSETS_DIR),
  });
  template = Template.fromStack(api);
});

// Las sentencias de IAM del rol de una función, por el nombre de la función.
function statementsOf(part: FunctionPart) {
  const [fn] = Object.values(
    template.findResources('AWS::Lambda::Function', {
      Properties: { FunctionName: functionName('dev', part) },
    }),
  ) as { Properties: { Role: { 'Fn::GetAtt': [string, string] } } }[];
  const roleRef = { Ref: fn?.Properties.Role['Fn::GetAtt'][0] };
  return iamStatements(template).filter((statement) =>
    statement.roles.some((role) => isDeepStrictEqual(role, roleRef)),
  );
}

describe('api stack', () => {
  it('composes the functions, the HTTP API and the alarms', () => {
    for (const part of FUNCTION_PARTS) {
      template.hasResourceProperties('AWS::Lambda::Function', { FunctionName: functionName('dev', part) });
    }
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    template.resourceCountIs('AWS::CloudWatch::Alarm', 6);
    template.resourceCountIs('AWS::SNS::Topic', 1);
  });

  it('reads the table and its index through references to the data stack', () => {
    const tableArn = {
      'Fn::GetStackOutput': {
        StackName: stackName('dev', 'data'),
        Region: REGION,
        OutputName: expect.stringMatching(/^PublishOutputFnGetAtt.*Arn/),
      },
    };
    const indexArn = { 'Fn::Join': ['', [tableArn, `/index/${GSI1}`]] };
    const expected = { api: [tableArn, indexArn], reconcile: [tableArn, indexArn], seed: [tableArn] };

    for (const part of FUNCTION_PARTS) {
      const statements = statementsOf(part).filter((statement) =>
        statement.actions.some((action) => action.startsWith('dynamodb:')),
      );

      expect(statements).toHaveLength(1);
      expect(statements[0]?.resources).toEqual(expected[part]);
    }
    template.resourceCountIs('AWS::DynamoDB::Table', 0);
  });

  it('counts PAID_WITHOUT_STOCK only in the api and reconcile log groups', () => {
    const filters = resourcesOfType(template, 'AWS::Logs::MetricFilter');
    const groupRef = (part: FunctionPart): unknown => ({
      Ref: Object.keys(
        template.findResources('AWS::Logs::LogGroup', {
          Properties: { LogGroupName: `/aws/lambda/${functionName('dev', part)}` },
        }),
      )[0],
    });
    const filtered = filters.map((filter) => filter.properties.LogGroupName);

    expect(filtered).toHaveLength(2);
    expect(filtered).toEqual(expect.arrayContaining([groupRef('api'), groupRef('reconcile')]));
    expect(filtered).not.toContainEqual(groupRef('seed'));
  });

  it('outputs ApiEndpoint, ApiFunctionName, ReconcileFunctionName and AlarmTopicArn', () => {
    const [httpApi] = Object.keys(template.findResources('AWS::ApiGatewayV2::Api'));
    const [topic] = Object.keys(template.findResources('AWS::SNS::Topic'));
    const refTo = (part: 'api' | 'reconcile'): unknown => ({
      Ref: Object.keys(
        template.findResources('AWS::Lambda::Function', {
          Properties: { FunctionName: functionName('dev', part) },
        }),
      )[0],
    });

    // `ApiEndpoint` ya trae `https://` y no lleva ruta de etapa.
    template.hasOutput(OUTPUTS.apiEndpoint, { Value: { 'Fn::GetAtt': [httpApi, 'ApiEndpoint'] } });
    template.hasOutput(OUTPUTS.apiFunctionName, { Value: refTo('api') });
    template.hasOutput(OUTPUTS.reconcileFunctionName, { Value: refTo('reconcile') });
    template.hasOutput(OUTPUTS.alarmTopicArn, { Value: { Ref: topic } });
  });
});

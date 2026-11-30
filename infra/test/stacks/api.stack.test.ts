import { Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { resolveLambdaAssets } from '../../src/config/lambda-assets.js';
import { FUNCTION_PARTS, GSI1, OUTPUTS, REGION, functionName, stackName } from '../../src/config/names.js';
import { STAGE_SETTINGS } from '../../src/config/stage-settings.js';
import { ApiStack } from '../../src/stacks/api.stack.js';
import { DataStack } from '../../src/stacks/data.stack.js';
import { iamStatements } from '../support/template-queries.js';
import {
  STUB_ASSETS_DIR,
  TEST_ACCOUNT,
  TEST_ALERT_EMAIL,
  TEST_GATEWAY_BASE_URL,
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
    alertEmail: TEST_ALERT_EMAIL,
    assets: resolveLambdaAssets(STUB_ASSETS_DIR),
  });
  template = Template.fromStack(api);
});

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
    const tableStatements = iamStatements(template).filter((statement) =>
      statement.actions.some((action) => action.startsWith('dynamodb:')),
    );

    // Las tres funciones leen la tabla (y `api` y `reconcile` también su índice) de la pila de datos.
    expect(tableStatements).toHaveLength(FUNCTION_PARTS.length);
    for (const statement of tableStatements) {
      expect(statement.resources[0]).toEqual(tableArn);
      if (statement.resources.length > 1) {
        expect(statement.resources[1]).toEqual({ 'Fn::Join': ['', [tableArn, `/index/${GSI1}`]] });
      }
    }
    expect(tableStatements.filter((statement) => statement.resources.length === 2)).toHaveLength(2);
    template.resourceCountIs('AWS::DynamoDB::Table', 0);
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

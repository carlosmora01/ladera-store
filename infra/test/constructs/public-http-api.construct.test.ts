import { join } from 'node:path';

import type { Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { REGION, resourceName } from '../../src/config/names.js';
import { PublicHttpApi } from '../../src/constructs/public-http-api.construct.js';
import { STAGE_SETTINGS } from '../../src/config/stage-settings.js';
import { resourcesOfType } from '../support/template-queries.js';
import { newTestStack, STUB_ASSETS_DIR, TEST_ACCOUNT } from '../support/test-app.js';

const ANY_ROUTE = 'ANY /api/{proxy+}';
const PAYMENT_ROUTE = 'POST /api/v1/transactions';
const LOOKUP_ROUTE = 'POST /api/v1/transactions/lookup';

let stack: Stack;
let template: Template;
let publicApi: PublicHttpApi;
let handler: LambdaFunction;

beforeAll(() => {
  stack = newTestStack();
  handler = new LambdaFunction(stack, 'Handler', {
    runtime: Runtime.NODEJS_24_X,
    handler: 'index.handler',
    code: Code.fromAsset(join(STUB_ASSETS_DIR, 'api')),
  });
  publicApi = new PublicHttpApi(stack, 'PublicApi', {
    stage: 'dev',
    settings: STAGE_SETTINGS.dev,
    handler,
  });
  template = Template.fromStack(stack);
});

function logicalIdOfRoute(routeKey: string): string {
  const route = resourcesOfType(template, 'AWS::ApiGatewayV2::Route').find(
    (candidate) => candidate.properties.RouteKey === routeKey,
  );
  if (route === undefined) throw new Error(`no route ${routeKey}`);
  return route.logicalId;
}

describe('public http api', () => {
  it('creates the HTTP API ladera-store-dev without CORS', () => {
    template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      Name: resourceName('dev'),
      ProtocolType: 'HTTP',
    });
    const [api] = resourcesOfType(template, 'AWS::ApiGatewayV2::Api');

    expect(api?.properties).not.toHaveProperty('CorsConfiguration');
  });

  it('routes ANY /api/{proxy+} and the two sensitive POST routes to one Lambda proxy integration', () => {
    const routes = resourcesOfType(template, 'AWS::ApiGatewayV2::Route');
    const [integration] = resourcesOfType(template, 'AWS::ApiGatewayV2::Integration');

    expect(routes.map((route) => route.properties.RouteKey).sort()).toEqual(
      [ANY_ROUTE, PAYMENT_ROUTE, LOOKUP_ROUTE].sort(),
    );
    template.resourceCountIs('AWS::ApiGatewayV2::Integration', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
      IntegrationType: 'AWS_PROXY',
      PayloadFormatVersion: '2.0',
      IntegrationUri: stack.resolve(handler.functionArn) as unknown,
    });
    for (const route of routes) {
      expect(route.properties.Target).toEqual({
        'Fn::Join': ['', ['integrations/', { Ref: integration?.logicalId }]],
      });
    }
  });

  it('throttles the $default stage at 10 per second with bursts of 20', () => {
    template.resourceCountIs('AWS::ApiGatewayV2::Stage', 1);
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AutoDeploy: true,
      DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
    });
  });

  it('throttles payment and lookup at 2 per second with bursts of 5', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      RouteSettings: Match.objectEquals({
        [PAYMENT_ROUTE]: { ThrottlingRateLimit: 2, ThrottlingBurstLimit: 5 },
        [LOOKUP_ROUTE]: { ThrottlingRateLimit: 2, ThrottlingBurstLimit: 5 },
      }),
    });
  });

  it('the stage depends on the throttled routes', () => {
    const [stage] = resourcesOfType(template, 'AWS::ApiGatewayV2::Stage');

    expect(stage?.dependsOn).toEqual(
      expect.arrayContaining([logicalIdOfRoute(PAYMENT_ROUTE), logicalIdOfRoute(LOOKUP_ROUTE)]),
    );
  });

  it('lets API Gateway invoke the function', () => {
    const [api] = resourcesOfType(template, 'AWS::ApiGatewayV2::Api');
    const permissions = resourcesOfType(template, 'AWS::Lambda::Permission');
    const sourceArn = (path: string): unknown => ({
      'Fn::Join': ['', [`arn:aws:execute-api:${REGION}:${TEST_ACCOUNT}:`, { Ref: api?.logicalId }, path]],
    });

    expect(permissions).toHaveLength(3);
    for (const permission of permissions) {
      expect(permission.properties).toMatchObject({
        Action: 'lambda:InvokeFunction',
        Principal: 'apigateway.amazonaws.com',
        FunctionName: stack.resolve(handler.functionArn) as unknown,
      });
    }
    // Una por ruta, siempre sobre este API.
    expect(permissions.map((permission) => permission.properties.SourceArn)).toEqual(
      expect.arrayContaining([
        sourceArn('/*/*/api/{proxy+}'),
        sourceArn('/*/*/api/v1/transactions'),
        sourceArn('/*/*/api/v1/transactions/lookup'),
      ]),
    );
  });

  it('keeps the execute-api endpoint enabled', () => {
    const [api] = resourcesOfType(template, 'AWS::ApiGatewayV2::Api');

    expect(api?.properties.DisableExecuteApiEndpoint ?? false).toBe(false);
  });

  it('exposes the execute-api domain name', () => {
    const [api] = resourcesOfType(template, 'AWS::ApiGatewayV2::Api');
    const domainName = stack.resolve(publicApi.domainName) as unknown;

    expect(domainName).toEqual({
      'Fn::Join': ['', [{ Ref: api?.logicalId }, `.execute-api.${REGION}.`, { Ref: 'AWS::URLSuffix' }]],
    });
  });
});

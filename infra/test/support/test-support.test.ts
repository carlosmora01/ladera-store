import { RemovalPolicy } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PolicyDocument, PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { Bucket } from 'aws-cdk-lib/aws-s3';
import { describe, expect, it } from '@jest/globals';

import { REGION } from '../../src/config/names.js';
import { iamStatements, resourcesOfType } from './template-queries.js';
import {
  newTestApp,
  newTestStack,
  STUB_ASSETS_DIR,
  TEST_ACCOUNT,
  testBootstrapConfig,
  testStageConfig,
} from './test-app.js';

const TABLE_ARN = 'arn:aws:dynamodb:us-east-1:123456789012:table/example';

describe('test app', () => {
  it('uses the context block of cdk.json', () => {
    expect(newTestApp().node.tryGetContext('@aws-cdk/aws-iam:minimizePolicies')).toBe(true);
  });

  it('builds stacks pinned to the test account and the fixed region', () => {
    const stack = newTestStack();

    expect(stack.account).toBe(TEST_ACCOUNT);
    expect(stack.region).toBe(REGION);
  });

  it('builds configs that accept overrides', () => {
    expect(testStageConfig().lambdaAssetsDir).toBe(STUB_ASSETS_DIR);
    expect(testStageConfig({ target: 'prod' }).target).toBe('prod');
    expect(testBootstrapConfig({ monthlyBudgetUsd: 9 }).monthlyBudgetUsd).toBe(9);
  });
});

describe('template queries', () => {
  it('lists resources with their policies and dependencies', () => {
    const stack = newTestStack();
    new Bucket(stack, 'Bucket', { removalPolicy: RemovalPolicy.RETAIN });

    const [bucket] = resourcesOfType(Template.fromStack(stack), 'AWS::S3::Bucket');

    expect(bucket).toMatchObject({
      type: 'AWS::S3::Bucket',
      deletionPolicy: 'Retain',
      updateReplacePolicy: 'Retain',
      dependsOn: [],
    });
    expect(resourcesOfType(Template.fromStack(stack), 'AWS::SNS::Topic')).toEqual([]);
  });

  it('flattens the statements of policies and inline role policies', () => {
    const stack = newTestStack();
    const role = new Role(stack, 'Role', {
      assumedBy: new ServicePrincipal('lambda.amazonaws.com'),
      inlinePolicies: {
        Inline: new PolicyDocument({
          statements: [new PolicyStatement({ actions: ['ssm:GetParameter'], resources: ['*'] })],
        }),
      },
    });
    role.addToPolicy(
      new PolicyStatement({ actions: ['dynamodb:GetItem', 'dynamodb:Query'], resources: [TABLE_ARN] }),
    );

    const statements = iamStatements(Template.fromStack(stack));

    expect(statements).toContainEqual(
      expect.objectContaining({
        effect: 'Allow',
        actions: ['dynamodb:GetItem', 'dynamodb:Query'],
        resources: [TABLE_ARN],
        roles: [{ Ref: expect.stringContaining('Role') }],
      }),
    );
    expect(statements).toContainEqual(
      expect.objectContaining({ effect: 'Allow', actions: ['ssm:GetParameter'], resources: ['*'] }),
    );
  });
});

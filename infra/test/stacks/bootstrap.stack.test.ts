import { Template, Match } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from '@jest/globals';

import {
  ASSUME_CDK_ROLES_POLICY_NAME,
  BOOTSTRAP_STACK_NAME,
  BUDGET_NAME,
  CDK_QUALIFIER,
  DEPLOY_ROLE_NAME,
  OUTPUTS,
  REGION,
} from '../../src/config/names.js';
import type { Stage } from '../../src/config/names.js';
import { BootstrapStack } from '../../src/stacks/bootstrap.stack.js';
import { iamStatements, resourcesOfType } from '../support/template-queries.js';
import {
  TEST_ACCOUNT,
  TEST_ALERT_EMAIL,
  TEST_IMMUTABLE_SUBJECT_PREFIX,
  TEST_SUBJECT_PREFIX,
  newTestApp,
} from '../support/test-app.js';

function bootstrapTemplate(
  deployEnvironments: readonly Stage[] = ['dev'],
  oidcSubjectPrefix = TEST_SUBJECT_PREFIX,
): Template {
  const stack = new BootstrapStack(newTestApp(), BOOTSTRAP_STACK_NAME, {
    env: { account: TEST_ACCOUNT, region: REGION },
    oidcSubjectPrefix,
    deployEnvironments,
    alertEmail: TEST_ALERT_EMAIL,
    monthlyBudgetUsd: 5,
  });
  return Template.fromStack(stack);
}

function onlyResource(template: Template, type: string) {
  const found = resourcesOfType(template, type);
  expect(found).toHaveLength(1);
  const [resource] = found;
  if (resource === undefined) throw new Error(`no ${type} in the template`);
  return resource;
}

const OIDC_PROVIDER_URL = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'sts.amazonaws.com';
const OIDC_HOST = 'token.actions.githubusercontent.com';

describe('BootstrapStack', () => {
  it('creates the GitHub OIDC provider for sts.amazonaws.com', () => {
    const template = bootstrapTemplate();

    template.resourceCountIs('AWS::IAM::OIDCProvider', 1);
    template.hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: OIDC_PROVIDER_URL,
      ClientIdList: [AUDIENCE],
      ThumbprintList: Match.absent(),
    });
  });

  it("the deploy role trusts only the repository's deploy environments", () => {
    const provider = onlyResource(bootstrapTemplate(), 'AWS::IAM::OIDCProvider');

    for (const environments of [['dev'], ['dev', 'prod']] as const) {
      const template = bootstrapTemplate(environments);
      const subjects = environments.map((name) => `${TEST_SUBJECT_PREFIX}:environment:${name}`);

      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: {
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Action: 'sts:AssumeRoleWithWebIdentity',
              Principal: { Federated: { Ref: provider.logicalId } },
              // Sin otras condiciones (ni `StringLike`).
              Condition: Match.exact({
                StringEquals: {
                  [`${OIDC_HOST}:aud`]: AUDIENCE,
                  [`${OIDC_HOST}:sub`]: subjects,
                },
              }),
            },
          ],
        },
      });
      expect(JSON.stringify(template.toJSON())).not.toContain('StringLike');
    }
  });

  it('trusts the immutable subject of the repository, one exact sub per environment', () => {
    const template = bootstrapTemplate(['dev', 'prod'], TEST_IMMUTABLE_SUBJECT_PREFIX);

    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Condition: Match.exact({
              StringEquals: {
                [`${OIDC_HOST}:aud`]: AUDIENCE,
                [`${OIDC_HOST}:sub`]: [
                  'repo:example-owner@123456/ladera-store@7654321:environment:dev',
                  'repo:example-owner@123456/ladera-store@7654321:environment:prod',
                ],
              },
            }),
          }),
        ],
      },
    });
    expect(JSON.stringify(template.toJSON())).not.toContain('StringLike');
    expect(JSON.stringify(template.toJSON())).not.toContain('*');
  });

  it('the deploy role can only assume the three CDK bootstrap roles', () => {
    const template = bootstrapTemplate();
    const role = onlyResource(template, 'AWS::IAM::Role');
    const arn = (kind: string) =>
      `arn:aws:iam::${TEST_ACCOUNT}:role/cdk-${CDK_QUALIFIER}-${kind}-role-${TEST_ACCOUNT}-${REGION}`;

    const statements = iamStatements(template);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatchObject({ policyLogicalId: role.logicalId, effect: 'Allow' });
    expect([...(statements[0]?.actions ?? [])].sort()).toEqual(['sts:AssumeRole', 'sts:TagSession']);
    expect(statements[0]?.resources).toEqual([arn('deploy'), arn('file-publishing'), arn('lookup')]);
    expect(role.properties).not.toHaveProperty('ManagedPolicyArns');
    expect(role.properties.Policies).toMatchObject([{ PolicyName: ASSUME_CDK_ROLES_POLICY_NAME }]);
    template.resourceCountIs('AWS::IAM::Policy', 0);
  });

  it('the deploy role is ladera-store-github-deploy with one-hour sessions', () => {
    expect(DEPLOY_ROLE_NAME).toBe('ladera-store-github-deploy');

    bootstrapTemplate().hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'ladera-store-github-deploy',
      MaxSessionDuration: 3600,
    });
  });

  it('creates a 5 USD monthly cost budget that emails at 80 % actual and 100 % forecasted', () => {
    const template = bootstrapTemplate();
    const subscribers = [{ SubscriptionType: 'EMAIL', Address: TEST_ALERT_EMAIL }];

    template.resourceCountIs('AWS::Budgets::Budget', 1);
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: {
        BudgetName: BUDGET_NAME,
        BudgetType: 'COST',
        TimeUnit: 'MONTHLY',
        BudgetLimit: { Amount: 5, Unit: 'USD' },
      },
      NotificationsWithSubscribers: [
        {
          Notification: {
            NotificationType: 'ACTUAL',
            ComparisonOperator: 'GREATER_THAN',
            Threshold: 80,
            ThresholdType: 'PERCENTAGE',
          },
          Subscribers: subscribers,
        },
        {
          Notification: {
            NotificationType: 'FORECASTED',
            ComparisonOperator: 'GREATER_THAN',
            Threshold: 100,
            ThresholdType: 'PERCENTAGE',
          },
          Subscribers: subscribers,
        },
      ],
    });
  });

  it('outputs DeployRoleArn', () => {
    const template = bootstrapTemplate();
    const role = onlyResource(template, 'AWS::IAM::Role');

    template.hasOutput(OUTPUTS.deployRoleArn, { Value: { 'Fn::GetAtt': [role.logicalId, 'Arn'] } });
  });
});

import { CfnOutput, Duration, Stack } from 'aws-cdk-lib';
import type { StackProps } from 'aws-cdk-lib';
import { CfnBudget } from 'aws-cdk-lib/aws-budgets';
import {
  Effect,
  OidcProviderNative,
  PolicyDocument,
  PolicyStatement,
  Role,
  WebIdentityPrincipal,
} from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

import { BUDGET_NAME, CDK_QUALIFIER, DEPLOY_ROLE_NAME, OUTPUTS } from '../config/names.js';
import type { Stage } from '../config/names.js';

export interface BootstrapStackProps extends StackProps {
  /** `<dueño>/<repositorio>` de GitHub: va en el `sub` del token. */
  readonly githubRepository: string;
  /** Entornos de GitHub que pueden desplegar (un `sub` por cada uno). */
  readonly deployEnvironments: readonly Stage[];
  readonly alertEmail: string;
  readonly monthlyBudgetUsd: number;
}

const OIDC_ISSUER = 'token.actions.githubusercontent.com';
const OIDC_AUDIENCE = 'sts.amazonaws.com';
// Los tres roles que crea `cdk bootstrap`.
const CDK_BOOTSTRAP_ROLE_KINDS = ['deploy', 'file-publishing', 'lookup'] as const;
const ASSUME_CDK_ROLES_POLICY = 'assume-cdk-bootstrap-roles';

const ACTUAL_ALERT_PERCENT = 80;
const FORECASTED_ALERT_PERCENT = 100;

/** Se despliega una vez a mano: rol de despliegue para GitHub Actions y presupuesto. */
export class BootstrapStack extends Stack {
  readonly deployRole: Role;

  constructor(scope: Construct, id: string, props: BootstrapStackProps) {
    super(scope, id, props);

    const provider = new OidcProviderNative(this, 'GithubOidcProvider', {
      url: `https://${OIDC_ISSUER}`,
      clientIds: [OIDC_AUDIENCE],
    });

    const subjects = props.deployEnvironments.map(
      (environment) => `repo:${props.githubRepository}:environment:${environment}`,
    );

    this.deployRole = new Role(this, 'DeployRole', {
      roleName: DEPLOY_ROLE_NAME,
      description: 'GitHub Actions: despliega las pilas de la tienda a través de los roles de cdk bootstrap',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: {
          [`${OIDC_ISSUER}:aud`]: OIDC_AUDIENCE,
          [`${OIDC_ISSUER}:sub`]: subjects,
        },
      }),
      inlinePolicies: {
        [ASSUME_CDK_ROLES_POLICY]: new PolicyDocument({
          statements: [
            new PolicyStatement({
              effect: Effect.ALLOW,
              actions: ['sts:AssumeRole', 'sts:TagSession'],
              resources: CDK_BOOTSTRAP_ROLE_KINDS.map(
                (kind) =>
                  `arn:${this.partition}:iam::${this.account}:role/cdk-${CDK_QUALIFIER}-${kind}-role-${this.account}-${this.region}`,
              ),
            }),
          ],
        }),
      },
    });

    const subscribers = [{ subscriptionType: 'EMAIL', address: props.alertEmail }];
    new CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: BUDGET_NAME,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: props.monthlyBudgetUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: 'ACTUAL',
            comparisonOperator: 'GREATER_THAN',
            threshold: ACTUAL_ALERT_PERCENT,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        },
        {
          notification: {
            notificationType: 'FORECASTED',
            comparisonOperator: 'GREATER_THAN',
            threshold: FORECASTED_ALERT_PERCENT,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        },
      ],
    });

    new CfnOutput(this, OUTPUTS.deployRoleArn, {
      value: this.deployRole.roleArn,
      description: 'Cópialo a la variable AWS_DEPLOY_ROLE_ARN de GitHub',
    });
  }
}

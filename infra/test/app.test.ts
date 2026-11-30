import { join } from 'node:path';

import type { Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from '@jest/globals';

import { buildLaderaStoreApp } from '../src/app.js';
import { DeployConfigError } from '../src/config/deploy-config.js';
import type { DeployConfig } from '../src/config/deploy-config.js';
import { BOOTSTRAP_STACK_NAME, OUTPUTS, REGION, STACK_PARTS, stackName } from '../src/config/names.js';
import type { Stage } from '../src/config/names.js';
import {
  STUB_ASSETS_DIR,
  TEST_ACCOUNT,
  TEST_CUSTOM_DOMAIN,
  TEST_DOMAIN,
  TEST_GATEWAY_BASE_URL,
  TEST_IMMUTABLE_SUBJECT_PREFIX,
  newTestApp,
  testBootstrapConfig,
  testStageConfig,
} from './support/test-app.js';

const GATEWAY_HOST = new URL(TEST_GATEWAY_BASE_URL).host;

function build(config: DeployConfig) {
  const app = newTestApp();
  const stacks = buildLaderaStoreApp(app, config);
  return { app, stacks };
}

function stackOf(stacks: readonly Stack[], part: (typeof STACK_PARTS)[number], stage: Stage = 'dev'): Stack {
  const found = stacks.find((stack) => stack.stackName === stackName(stage, part));
  if (found === undefined) throw new Error(`no ${part} stack`);
  return found;
}

interface OutputReference {
  StackName: string;
  OutputName: string;
}

// Todas las `Fn::GetStackOutput` de una plantilla.
function referencedOutputs(value: unknown): OutputReference[] {
  if (typeof value !== 'object' || value === null) return [];
  if ('Fn::GetStackOutput' in value) return [value['Fn::GetStackOutput'] as OutputReference];
  return Object.values(value).flatMap(referencedOutputs);
}

describe('buildLaderaStoreApp', () => {
  it('bootstrap synthesizes only ladera-store-bootstrap', () => {
    const { app, stacks } = build(testBootstrapConfig());

    expect(stacks.map((stack) => stack.stackName)).toEqual([BOOTSTRAP_STACK_NAME]);
    expect(app.synth().stacks.map((stack) => stack.stackName)).toEqual([BOOTSTRAP_STACK_NAME]);
  });

  it('the bootstrap trust uses the configured OIDC subject prefix', () => {
    const { stacks } = build(testBootstrapConfig({ oidcSubjectPrefix: TEST_IMMUTABLE_SUBJECT_PREFIX }));
    const [bootstrap] = stacks;
    if (bootstrap === undefined) throw new Error('no bootstrap stack');

    Template.fromStack(bootstrap).hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Condition: {
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:sub': [
                  `${TEST_IMMUTABLE_SUBJECT_PREFIX}:environment:dev`,
                ],
              }),
            },
          }),
        ],
      },
    });
  });

  it('dev synthesizes data, api and web for the configured account in us-east-1', () => {
    const { app, stacks } = build(testStageConfig());

    expect(stacks.map((stack) => stack.stackName)).toEqual(STACK_PARTS.map((part) => stackName('dev', part)));
    expect(
      app
        .synth()
        .stacks.map((stack) => stack.stackName)
        .sort(),
    ).toEqual(STACK_PARTS.map((part) => stackName('dev', part)).sort());
    for (const stack of stacks) {
      expect(stack.account).toBe(TEST_ACCOUNT);
      expect(stack.region).toBe(REGION);
    }
  });

  it('web depends on api and api on data', () => {
    const assembly = build(testStageConfig()).app.synth();
    const dependenciesOf = (part: (typeof STACK_PARTS)[number]): string[] =>
      assembly
        .getStackByName(stackName('dev', part))
        .dependencies.map((dependency) => dependency.id)
        .filter((id) => !id.endsWith('.assets'));

    expect(dependenciesOf('web')).toEqual([stackName('dev', 'api')]);
    expect(dependenciesOf('api')).toEqual([stackName('dev', 'data')]);
    expect(dependenciesOf('data')).toEqual([]);
  });

  it('the web origin imports the API domain from the api stack', () => {
    const { stacks } = build(testStageConfig());
    const apiDomain = {
      'Fn::Join': [
        '',
        [
          {
            'Fn::GetStackOutput': {
              StackName: stackName('dev', 'api'),
              Region: REGION,
              OutputName: Match.stringLikeRegexp('^PublishOutputRef'),
            },
          },
          '.execute-api.us-east-1.',
          { Ref: 'AWS::URLSuffix' },
        ],
      ],
    };

    Template.fromStack(stackOf(stacks, 'web')).hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Origins: Match.arrayWith([Match.objectLike({ DomainName: apiDomain })]),
      }),
    });
  });

  it('every output read from another stack exists in the stack that produces it', () => {
    for (const customDomain of [undefined, TEST_CUSTOM_DOMAIN]) {
      const { app } = build(testStageConfig({ customDomain }));
      const assembly = app.synth();
      const links = new Set<string>();

      for (const stack of assembly.stacks) {
        for (const { StackName, OutputName } of referencedOutputs(stack.template)) {
          const producer = assembly.getStackByName(StackName).template as {
            Outputs?: Record<string, unknown>;
          };

          expect(Object.keys(producer.Outputs ?? {})).toContain(OutputName);
          links.add(`${stack.stackName}->${StackName}`);
        }
      }
      expect([...links].sort()).toEqual([
        `${stackName('dev', 'api')}->${stackName('dev', 'data')}`,
        `${stackName('dev', 'web')}->${stackName('dev', 'api')}`,
      ]);
    }
  });

  it('the table is retained under its own name and the api stack reads it from the data stack', () => {
    const { stacks } = build(testStageConfig());

    const data = Template.fromStack(stackOf(stacks, 'data'));
    data.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'ladera-store-dev' });
    data.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Retain', UpdateReplacePolicy: 'Retain' });
    Template.fromStack(stackOf(stacks, 'api')).resourceCountIs('AWS::DynamoDB::Table', 0);
  });

  it('prod stacks have termination protection and dev stacks do not', () => {
    const prod = build(testStageConfig({ target: 'prod' })).stacks;
    const dev = build(testStageConfig({ target: 'dev' })).stacks;

    expect(prod.map((stack) => stack.stackName)).toEqual(STACK_PARTS.map((part) => stackName('prod', part)));
    expect(prod.every((stack) => stack.terminationProtection)).toBe(true);
    expect(dev.some((stack) => stack.terminationProtection)).toBe(false);
  });

  it('tags the stacks with project and stage', () => {
    const stage = build(testStageConfig({ target: 'prod' }));
    const bootstrap = build(testBootstrapConfig());

    for (const stack of stage.app.synth().stacks) {
      expect(stack.tags).toEqual({ project: 'ladera-store', stage: 'prod' });
    }
    expect(bootstrap.app.synth().stacks.map((stack) => stack.tags)).toEqual([{ project: 'ladera-store' }]);
  });

  it('the gateway URL reaches only the function environments and the site CSP', () => {
    const { stacks } = build(testStageConfig());
    const types = new Set<string>();

    for (const stack of stacks) {
      const template = Template.fromStack(stack).toJSON() as {
        Resources: Record<string, { Type: string }>;
      } & Record<string, unknown>;
      const { Resources: resources, ...rest } = template;
      for (const resource of Object.values(resources)) {
        if (JSON.stringify(resource).includes(GATEWAY_HOST)) types.add(resource.Type);
      }
      expect(JSON.stringify(rest)).not.toContain(GATEWAY_HOST);
    }

    expect([...types].sort()).toEqual(['AWS::CloudFront::ResponseHeadersPolicy', 'AWS::Lambda::Function']);
  });

  it('fails with the bundle hint when the Lambda assets are missing', () => {
    const app = newTestApp();
    const config = testStageConfig({ lambdaAssetsDir: join(STUB_ASSETS_DIR, 'missing') });

    expect(() => buildLaderaStoreApp(app, config)).toThrow(DeployConfigError);
    expect(() => buildLaderaStoreApp(app, config)).toThrow(/npm run bundle -w apps\/api/);
    expect(app.node.children).toEqual([]);
  });
});

describe('buildLaderaStoreApp with a custom domain', () => {
  const typesOf = (stacks: readonly Stack[]): string[] =>
    stacks.flatMap((stack) =>
      Object.values(
        (Template.fromStack(stack).toJSON() as { Resources: Record<string, { Type: string }> }).Resources,
      ).map((resource) => resource.Type),
    );

  it('keeps the templates free of certificates, records and the api edge without a domain', () => {
    const { stacks } = build(testStageConfig());
    const api = Template.fromStack(stackOf(stacks, 'api'));
    const web = Template.fromStack(stackOf(stacks, 'web'));
    const types = typesOf(stacks);

    expect(types).not.toContain('AWS::CertificateManager::Certificate');
    expect(types).not.toContain('AWS::Route53::RecordSet');
    api.resourceCountIs('AWS::CloudFront::Distribution', 0);
    web.resourceCountIs('AWS::CloudFront::Distribution', 1);
    web.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({ Aliases: Match.absent(), ViewerCertificate: Match.absent() }),
    });
    expect(api.toJSON().Outputs).not.toHaveProperty(OUTPUTS.publicApiUrl);
    web.hasOutput(OUTPUTS.siteUrl, {
      Value: { 'Fn::Join': ['', ['https://', { 'Fn::GetAtt': [Match.anyValue(), 'DomainName'] }]] },
    });
  });

  it('outputs SiteUrl on the domain and PublicApiUrl only with a domain', () => {
    const { stacks } = build(testStageConfig({ customDomain: TEST_CUSTOM_DOMAIN }));
    const api = Template.fromStack(stackOf(stacks, 'api'));
    const web = Template.fromStack(stackOf(stacks, 'web'));

    web.hasOutput(OUTPUTS.siteUrl, { Value: `https://${TEST_DOMAIN}` });
    api.hasOutput(OUTPUTS.publicApiUrl, { Value: `https://api.${TEST_DOMAIN}` });
    api.resourceCountIs('AWS::CloudFront::Distribution', 1);
    api.hasOutput(OUTPUTS.apiEndpoint, { Value: Match.objectLike({ 'Fn::GetAtt': Match.anyValue() }) });
    expect(typesOf(stacks).filter((type) => type === 'AWS::CertificateManager::Certificate')).toHaveLength(2);
  });
});

import { readFileSync } from 'node:fs';

import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import {
  DEPLOY_ROLE_NAME,
  OUTPUTS,
  ORIGIN_VERIFY_HEADER,
  parameterNames,
  resourceName,
} from '../../src/config/names.js';
import { SPA_REWRITE_FUNCTION_PATH } from '../../src/edge/spa-rewrite.js';
import type { WebStack } from '../../src/stacks/web.stack.js';
import { iamStatements, resourcesOfType } from '../support/template-queries.js';
import { API_DOMAIN, buildWebStack, idOfHeadersPolicy } from '../support/web-stack-fixture.js';

const CACHING_OPTIMIZED = '658327ea-f89d-4fab-a63d-7e88639e58f6';
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const ALL_VIEWER_EXCEPT_HOST_HEADER = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

let web: WebStack;
let template: Template;

beforeAll(() => {
  ({ web, template } = buildWebStack());
});

const resolve = (value: unknown): unknown => web.resolve(value) as unknown;

describe('web stack', () => {
  it('keeps the bucket private, encrypted, owner-enforced and TLS-only', () => {
    template.resourceCountIs('AWS::S3::Bucket', 1);
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
      },
      OwnershipControls: { Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }] },
    });
    const [bucket] = resourcesOfType(template, 'AWS::S3::Bucket');

    expect(bucket).toMatchObject({ deletionPolicy: 'Delete', updateReplacePolicy: 'Delete' });
    for (const property of ['WebsiteConfiguration', 'VersioningConfiguration', 'BucketName']) {
      expect(bucket?.properties).not.toHaveProperty(property);
    }
    template.resourceCountIs('Custom::S3AutoDeleteObjects', 1);
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Action: 's3:*',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ]),
      },
    });
  });

  it('lets only this distribution read the bucket through OAC', () => {
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    template.hasResourceProperties('AWS::CloudFront::OriginAccessControl', {
      OriginAccessControlConfig: Match.objectLike({
        OriginAccessControlOriginType: 's3',
        SigningProtocol: 'sigv4',
        SigningBehavior: 'always',
      }),
    });
    const [bucketPolicy] = resourcesOfType(template, 'AWS::S3::BucketPolicy');
    const statements = (bucketPolicy?.properties.PolicyDocument as { Statement: Record<string, unknown>[] })
      .Statement;
    const cloudFrontReads = statements.filter(
      (statement) =>
        statement.Effect === 'Allow' &&
        JSON.stringify(statement.Principal) === JSON.stringify({ Service: 'cloudfront.amazonaws.com' }),
    );

    // Solo CloudFront y el rol del borrado automático de objetos reciben permisos.
    const [autoDeleteRole] = Object.keys(template.findResources('AWS::IAM::Role')).filter((id) =>
      id.startsWith('CustomS3AutoDeleteObjectsCustomResourceProviderRole'),
    );
    expect(autoDeleteRole).toBeDefined();
    expect(
      statements.filter((statement) => statement.Effect === 'Allow').map((statement) => statement.Principal),
    ).toEqual([{ AWS: { 'Fn::GetAtt': [autoDeleteRole, 'Arn'] } }, { Service: 'cloudfront.amazonaws.com' }]);
    expect(cloudFrontReads).toHaveLength(1);
    expect(cloudFrontReads[0]).toMatchObject({
      Action: 's3:GetObject',
      Resource: resolve(web.bucket.arnForObjects('*')),
      Condition: {
        StringEquals: {
          'AWS:SourceArn': {
            'Fn::Join': [
              '',
              [
                'arn:',
                { Ref: 'AWS::Partition' },
                ':cloudfront::',
                { Ref: 'AWS::AccountId' },
                ':distribution/',
                resolve(web.distribution.distributionId),
              ],
            ],
          },
        },
      },
    });
  });

  it('serves the SPA by default with CachingOptimized, the rewrite function and the site headers', () => {
    const [rewrite] = Object.keys(template.findResources('AWS::CloudFront::Function'));

    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({
          CachePolicyId: CACHING_OPTIMIZED,
          ViewerProtocolPolicy: 'redirect-to-https',
          AllowedMethods: ['GET', 'HEAD'],
          ResponseHeadersPolicyId: { Ref: idOfHeadersPolicy(template, resourceName('dev', 'site-headers')) },
          FunctionAssociations: [
            { EventType: 'viewer-request', FunctionARN: { 'Fn::GetAtt': [rewrite, 'FunctionARN'] } },
          ],
        }),
      }),
    });
    template.resourceCountIs('AWS::CloudFront::Function', 1);
    template.hasResourceProperties('AWS::CloudFront::Function', {
      Name: resourceName('dev', 'spa-rewrite'),
      AutoPublish: true,
      FunctionCode: readFileSync(SPA_REWRITE_FUNCTION_PATH, 'utf8'),
      FunctionConfig: Match.objectLike({ Runtime: 'cloudfront-js-2.0' }),
    });
  });

  it('routes /api/* to the HTTP API without cache, with every method, HTTPS only and AllViewerExceptHostHeader', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: Match.arrayWith([
          Match.objectEquals({
            PathPattern: '/api/*',
            TargetOriginId: Match.anyValue(),
            Compress: true,
            CachePolicyId: CACHING_DISABLED,
            OriginRequestPolicyId: ALL_VIEWER_EXCEPT_HOST_HEADER,
            ViewerProtocolPolicy: 'https-only',
            AllowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'POST', 'DELETE'],
            ResponseHeadersPolicyId: { Ref: idOfHeadersPolicy(template, resourceName('dev', 'api-headers')) },
          }),
        ]),
      }),
    });
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Origins: Match.arrayWith([
          Match.objectLike({
            DomainName: API_DOMAIN,
            CustomOriginConfig: Match.objectLike({
              OriginProtocolPolicy: 'https-only',
              OriginSSLProtocols: ['TLSv1.2'],
              OriginReadTimeout: 30,
            }),
          }),
        ]),
      }),
    });
  });

  it('sends x-origin-verify from the SSM parameter', () => {
    const parameterName = parameterNames('dev').originVerifySecret;
    const [parameterId] = Object.keys(
      template.findParameters('*', { Type: 'AWS::SSM::Parameter::Value<String>', Default: parameterName }),
    );

    expect(parameterId).toBeDefined();
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Origins: Match.arrayWith([
          Match.objectLike({
            DomainName: API_DOMAIN,
            OriginCustomHeaders: [{ HeaderName: ORIGIN_VERIFY_HEADER, HeaderValue: { Ref: parameterId } }],
          }),
        ]),
      }),
    });
    expect(JSON.stringify(template.toJSON())).not.toMatch(/"HeaderValue":"[^"]/);
  });

  it('has no custom error responses', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({ CustomErrorResponses: Match.absent() }),
    });
  });

  it('uses PriceClass_All, HTTP/2 and 3, IPv6 and index.html as root', () => {
    template.resourceCountIs('AWS::CloudFront::Distribution', 1);
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Enabled: true,
        Comment: resourceName('dev'),
        PriceClass: 'PriceClass_All',
        HttpVersion: 'http2and3',
        IPV6Enabled: true,
        DefaultRootObject: 'index.html',
      }),
    });
  });

  it('grants the deploy role exactly this bucket and this distribution', () => {
    const forDeployRole = (roles: unknown): boolean =>
      JSON.stringify(roles) === JSON.stringify([DEPLOY_ROLE_NAME]);
    const policies = resourcesOfType(template, 'AWS::IAM::Policy').filter((policy) =>
      forDeployRole(policy.properties.Roles),
    );
    const statements = iamStatements(template).filter((statement) => forDeployRole(statement.roles));
    const invalidation = statements.filter((statement) =>
      statement.actions.includes('cloudfront:CreateInvalidation'),
    );
    const storage = statements.filter((statement) =>
      statement.actions.some((action) => action.startsWith('s3:')),
    );

    expect(policies).toHaveLength(1);
    expect(invalidation).toHaveLength(1);
    expect(invalidation[0]?.actions).toEqual(['cloudfront:CreateInvalidation']);
    expect(invalidation[0]?.resources).toEqual([resolve(web.distribution.distributionArn)]);
    // Sin comodines y sin borrar: el despliegue no usa `--delete`.
    expect(storage.map((statement) => [statement.actions, statement.resources])).toEqual([
      [['s3:ListBucket'], [resolve(web.bucket.bucketArn)]],
      [['s3:GetObject', 's3:PutObject'], [resolve(web.bucket.arnForObjects('*'))]],
    ]);
    expect(statements).toHaveLength(invalidation.length + storage.length);
    for (const statement of statements) {
      expect(statement.resources).not.toContain('*');
      for (const action of statement.actions) expect(action).not.toContain('*');
    }
  });

  it('outputs SiteUrl, DistributionId and SiteBucketName', () => {
    template.hasOutput(OUTPUTS.siteUrl, {
      Value: resolve(`https://${web.distribution.distributionDomainName}`),
    });
    template.hasOutput(OUTPUTS.distributionId, { Value: resolve(web.distribution.distributionId) });
    template.hasOutput(OUTPUTS.siteBucketName, { Value: resolve(web.bucket.bucketName) });
  });
});

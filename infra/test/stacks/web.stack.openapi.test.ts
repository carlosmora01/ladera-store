import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { EDGE_RESOURCES, resourceName } from '../../src/config/names.js';
import { buildSiteContentSecurityPolicy } from '../../src/edge/content-security-policy.js';
import { RESPONSE_HEADERS_POLICY, openApiHeadersConfig } from '../support/response-headers.js';
import { resourcesOfType } from '../support/template-queries.js';
import { TEST_GATEWAY_ORIGIN } from '../support/test-app.js';
import { buildWebStack, idOfHeadersPolicy } from '../support/web-stack-fixture.js';

const CACHING_OPTIMIZED = '658327ea-f89d-4fab-a63d-7e88639e58f6';

let template: Template;

// El origen y la política de la conducta por defecto, para comparar con las de `/openapi.json`.
function defaultBehavior(): { TargetOriginId: string } {
  const [distribution] = resourcesOfType(template, 'AWS::CloudFront::Distribution');
  return (distribution?.properties.DistributionConfig as { DefaultCacheBehavior: { TargetOriginId: string } })
    .DefaultCacheBehavior;
}

beforeAll(() => {
  template = buildWebStack().template;
});

describe('web stack /openapi.json behavior', () => {
  it('serves /openapi.json from the same bucket origin without a function', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: Match.arrayWith([
          Match.objectEquals({
            PathPattern: '/openapi.json',
            TargetOriginId: defaultBehavior().TargetOriginId,
            Compress: true,
            CachePolicyId: CACHING_OPTIMIZED,
            ViewerProtocolPolicy: 'redirect-to-https',
            AllowedMethods: ['GET', 'HEAD'],
            ResponseHeadersPolicyId: {
              Ref: idOfHeadersPolicy(template, resourceName('dev', EDGE_RESOURCES.openapiHeaders)),
            },
          }),
        ]),
      }),
    });
  });

  it('keeps only the bucket and the API as origins and only these two extra behaviors', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: Match.arrayEquals([
          Match.objectLike({ PathPattern: '/api/*' }),
          Match.objectLike({ PathPattern: '/openapi.json' }),
        ]),
      }),
    });
    const [distribution] = resourcesOfType(template, 'AWS::CloudFront::Distribution');
    const { Origins } = distribution?.properties.DistributionConfig as { Origins: unknown[] };

    expect(Origins).toHaveLength(2);
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    template.resourceCountIs('AWS::CloudFront::Function', 1);
  });

  it('openapi headers add CORS for any origin, GET and HEAD, no credentials, to the site security headers', () => {
    template.hasResourceProperties(RESPONSE_HEADERS_POLICY, {
      ResponseHeadersPolicyConfig: Match.objectEquals(
        openApiHeadersConfig(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN)),
      ),
    });
    expect(openApiHeadersConfig('csp')).toMatchObject({ Name: 'ladera-store-dev-openapi-headers' });
  });
});

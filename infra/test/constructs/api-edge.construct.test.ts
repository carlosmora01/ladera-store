import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { EDGE_RESOURCES, ORIGIN_VERIFY_HEADER, parameterNames } from '../../src/config/names.js';
import { ApiEdge } from '../../src/constructs/api-edge.construct.js';
import { RESPONSE_HEADERS_POLICY, apiHeadersConfig } from '../support/response-headers.js';
import { resourcesOfType } from '../support/template-queries.js';
import { TEST_CUSTOM_DOMAIN, TEST_DOMAIN, TEST_HOSTED_ZONE_ID, newTestStack } from '../support/test-app.js';
import { API_DOMAIN } from '../support/web-stack-fixture.js';

const API_HOST = `api.${TEST_DOMAIN}`;
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const ALL_VIEWER_EXCEPT_HOST_HEADER = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

let template: Template;

beforeAll(() => {
  const stack = newTestStack();
  new ApiEdge(stack, 'ApiEdge', {
    stage: 'dev',
    apiDomainName: API_DOMAIN,
    customDomain: TEST_CUSTOM_DOMAIN,
  });
  template = Template.fromStack(stack);
});

describe('ApiEdge', () => {
  it('serves api.<domain> through its own distribution with x-origin-verify, no cache and no functions', () => {
    const [certificateId] = Object.keys(template.findResources('AWS::CertificateManager::Certificate'));
    const [policyId] = Object.keys(template.findResources(RESPONSE_HEADERS_POLICY));
    const [parameterId] = Object.keys(
      template.findParameters('*', {
        Type: 'AWS::SSM::Parameter::Value<String>',
        Default: parameterNames('dev').originVerifySecret,
      }),
    );

    template.resourceCountIs('AWS::CloudFront::Distribution', 1);
    template.resourceCountIs('AWS::CloudFront::Function', 0);
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: [API_HOST],
        PriceClass: 'PriceClass_All',
        HttpVersion: 'http2and3',
        ViewerCertificate: Match.objectLike({
          AcmCertificateArn: { Ref: certificateId },
          MinimumProtocolVersion: 'TLSv1.2_2021',
        }),
        DefaultCacheBehavior: Match.objectLike({
          CachePolicyId: CACHING_DISABLED,
          OriginRequestPolicyId: ALL_VIEWER_EXCEPT_HOST_HEADER,
          ViewerProtocolPolicy: 'https-only',
          AllowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'POST', 'DELETE'],
          ResponseHeadersPolicyId: { Ref: policyId },
          FunctionAssociations: Match.absent(),
        }),
        CacheBehaviors: Match.absent(),
        CustomErrorResponses: Match.absent(),
        Origins: [
          Match.objectLike({
            DomainName: API_DOMAIN,
            CustomOriginConfig: Match.objectLike({
              OriginProtocolPolicy: 'https-only',
              OriginSSLProtocols: ['TLSv1.2'],
              OriginReadTimeout: 30,
            }),
            OriginCustomHeaders: [{ HeaderName: ORIGIN_VERIFY_HEADER, HeaderValue: { Ref: parameterId } }],
          }),
        ],
      }),
    });
    template.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: API_HOST,
      ValidationMethod: 'DNS',
      SubjectAlternativeNames: Match.absent(),
      DomainValidationOptions: [{ DomainName: API_HOST, HostedZoneId: TEST_HOSTED_ZONE_ID }],
    });
  });

  it('answers with the same headers as the API behind the site', () => {
    template.resourceCountIs(RESPONSE_HEADERS_POLICY, 1);
    template.hasResourceProperties(RESPONSE_HEADERS_POLICY, {
      ResponseHeadersPolicyConfig: Match.objectEquals(apiHeadersConfig(EDGE_RESOURCES.apiEdgeHeaders)),
    });
  });

  it('points A and AAAA alias records for api at the api edge', () => {
    const [distributionId] = Object.keys(template.findResources('AWS::CloudFront::Distribution'));

    expect(resourcesOfType(template, 'AWS::Route53::RecordSet')).toHaveLength(2);
    for (const type of ['A', 'AAAA']) {
      template.hasResourceProperties('AWS::Route53::RecordSet', {
        Name: `${API_HOST}.`,
        Type: type,
        HostedZoneId: TEST_HOSTED_ZONE_ID,
        AliasTarget: Match.objectLike({ DNSName: { 'Fn::GetAtt': [distributionId, 'DomainName'] } }),
      });
    }
    expect(Object.keys(template.findResources('AWS::Route53::HostedZone'))).toEqual([]);
  });
});

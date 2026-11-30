import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from '@jest/globals';

import { OUTPUTS } from '../../src/config/names.js';
import { resourcesOfType } from '../support/template-queries.js';
import { TEST_CUSTOM_DOMAIN, TEST_DOMAIN, TEST_HOSTED_ZONE_ID } from '../support/test-app.js';
import { buildWebStack } from '../support/web-stack-fixture.js';

const WWW = `www.${TEST_DOMAIN}`;

let template: Template;

beforeAll(() => {
  template = buildWebStack({ customDomain: TEST_CUSTOM_DOMAIN }).template;
});

describe('web stack with a custom domain', () => {
  it('serves the site on the apex and www with a DNS-validated certificate', () => {
    const [certificateId] = Object.keys(template.findResources('AWS::CertificateManager::Certificate'));

    template.resourceCountIs('AWS::CertificateManager::Certificate', 1);
    template.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: TEST_DOMAIN,
      SubjectAlternativeNames: [WWW],
      ValidationMethod: 'DNS',
      DomainValidationOptions: [
        { DomainName: TEST_DOMAIN, HostedZoneId: TEST_HOSTED_ZONE_ID },
        { DomainName: WWW, HostedZoneId: TEST_HOSTED_ZONE_ID },
      ],
    });
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: [TEST_DOMAIN, WWW],
        ViewerCertificate: Match.objectLike({
          AcmCertificateArn: { Ref: certificateId },
          MinimumProtocolVersion: 'TLSv1.2_2021',
          SslSupportMethod: 'sni-only',
        }),
      }),
    });
  });

  it('points A and AAAA alias records for the apex and www at the site distribution', () => {
    const [distributionId] = Object.keys(template.findResources('AWS::CloudFront::Distribution'));
    const records = resourcesOfType(template, 'AWS::Route53::RecordSet');

    expect(records).toHaveLength(4);
    for (const type of ['A', 'AAAA']) {
      for (const name of [TEST_DOMAIN, WWW]) {
        template.hasResourceProperties('AWS::Route53::RecordSet', {
          Name: `${name}.`,
          Type: type,
          HostedZoneId: TEST_HOSTED_ZONE_ID,
          AliasTarget: Match.objectLike({ DNSName: { 'Fn::GetAtt': [distributionId, 'DomainName'] } }),
        });
      }
    }
  });

  it('keeps the API origin and the private bucket as they are', () => {
    template.hasOutput(OUTPUTS.siteUrl, { Value: `https://${TEST_DOMAIN}` });
    template.resourceCountIs('AWS::CloudFront::Distribution', 1);
    template.resourceCountIs('AWS::CloudFront::Function', 1);
    template.resourceCountIs('AWS::S3::Bucket', 1);
  });
});

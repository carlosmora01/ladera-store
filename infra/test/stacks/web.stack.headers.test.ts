import { Match } from 'aws-cdk-lib/assertions';
import { describe, it } from '@jest/globals';

import { resourceName } from '../../src/config/names.js';
import {
  API_CONTENT_SECURITY_POLICY,
  buildSiteContentSecurityPolicy,
} from '../../src/edge/content-security-policy.js';
import { buildWebStack } from '../support/web-stack-fixture.js';
import { TEST_GATEWAY_ORIGIN } from '../support/test-app.js';

const OTHER_GATEWAY_ORIGIN = 'https://other-gateway.example:8443';
const POLICIES = 'AWS::CloudFront::ResponseHeadersPolicy';

const HSTS = { AccessControlMaxAgeSec: 63072000, IncludeSubdomains: false, Preload: false, Override: true };
const PERMISSIONS_POLICY = {
  Header: 'Permissions-Policy',
  Value: 'camera=(), microphone=(), geolocation=(), payment=()',
  Override: true,
};
const OPENER_POLICY = { Header: 'Cross-Origin-Opener-Policy', Value: 'same-origin', Override: true };

function siteHeadersConfig(contentSecurityPolicy: string): Record<string, unknown> {
  return {
    Name: resourceName('dev', 'site-headers'),
    SecurityHeadersConfig: {
      StrictTransportSecurity: HSTS,
      ContentSecurityPolicy: { ContentSecurityPolicy: contentSecurityPolicy, Override: true },
      ContentTypeOptions: { Override: true },
      FrameOptions: { FrameOption: 'DENY', Override: true },
      ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
      XSSProtection: { Protection: false, Override: true },
    },
    CustomHeadersConfig: { Items: [PERMISSIONS_POLICY, OPENER_POLICY] },
  };
}

describe('web stack response headers', () => {
  it('site headers carry HSTS, nosniff, DENY, the referrer policy and the CSP with the configured origin', () => {
    buildWebStack().template.hasResourceProperties(POLICIES, {
      ResponseHeadersPolicyConfig: Match.objectEquals(
        siteHeadersConfig(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN)),
      ),
    });
    buildWebStack(OTHER_GATEWAY_ORIGIN).template.hasResourceProperties(POLICIES, {
      ResponseHeadersPolicyConfig: Match.objectEquals(
        siteHeadersConfig(buildSiteContentSecurityPolicy(OTHER_GATEWAY_ORIGIN)),
      ),
    });
  });

  it('api headers add Cache-Control no-store and the API CSP', () => {
    const { template } = buildWebStack();

    template.hasResourceProperties(POLICIES, {
      ResponseHeadersPolicyConfig: Match.objectEquals({
        Name: resourceName('dev', 'api-headers'),
        SecurityHeadersConfig: {
          StrictTransportSecurity: HSTS,
          ContentSecurityPolicy: { ContentSecurityPolicy: API_CONTENT_SECURITY_POLICY, Override: true },
          ContentTypeOptions: { Override: true },
          FrameOptions: { FrameOption: 'DENY', Override: true },
          ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
          XSSProtection: { Protection: false, Override: true },
        },
        CustomHeadersConfig: {
          Items: [
            PERMISSIONS_POLICY,
            OPENER_POLICY,
            { Header: 'Cache-Control', Value: 'no-store', Override: true },
          ],
        },
      }),
    });
    template.resourceCountIs(POLICIES, 2);
  });
});

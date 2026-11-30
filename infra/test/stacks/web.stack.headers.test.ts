import { Match } from 'aws-cdk-lib/assertions';
import { describe, it } from '@jest/globals';

import { EDGE_RESOURCES } from '../../src/config/names.js';
import { buildSiteContentSecurityPolicy } from '../../src/edge/content-security-policy.js';
import { TEST_GATEWAY_ORIGIN } from '../support/test-app.js';
import { RESPONSE_HEADERS_POLICY, apiHeadersConfig, siteHeadersConfig } from '../support/response-headers.js';
import { buildWebStack } from '../support/web-stack-fixture.js';

const OTHER_GATEWAY_ORIGIN = 'https://other-gateway.example:8443';

describe('web stack response headers', () => {
  it('site headers carry HSTS, nosniff, DENY, the referrer policy and the CSP with the configured origin', () => {
    buildWebStack().template.hasResourceProperties(RESPONSE_HEADERS_POLICY, {
      ResponseHeadersPolicyConfig: Match.objectEquals(
        siteHeadersConfig(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN)),
      ),
    });
    buildWebStack({ gatewayOrigin: OTHER_GATEWAY_ORIGIN }).template.hasResourceProperties(
      RESPONSE_HEADERS_POLICY,
      {
        ResponseHeadersPolicyConfig: Match.objectEquals(
          siteHeadersConfig(buildSiteContentSecurityPolicy(OTHER_GATEWAY_ORIGIN)),
        ),
      },
    );
  });

  it('api headers add Cache-Control no-store and the API CSP', () => {
    const { template } = buildWebStack();

    template.hasResourceProperties(RESPONSE_HEADERS_POLICY, {
      ResponseHeadersPolicyConfig: Match.objectEquals(apiHeadersConfig(EDGE_RESOURCES.apiHeaders)),
    });
    template.resourceCountIs(RESPONSE_HEADERS_POLICY, 3);
  });
});

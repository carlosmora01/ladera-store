import { Template } from 'aws-cdk-lib/assertions';

import { REGION, stackName } from '../../src/config/names.js';
import { WebStack } from '../../src/stacks/web.stack.js';
import { newTestApp, TEST_ACCOUNT, TEST_GATEWAY_ORIGIN } from './test-app.js';

export const API_DOMAIN = 'abc123.execute-api.us-east-1.amazonaws.com';

export function buildWebStack(gatewayOrigin = TEST_GATEWAY_ORIGIN): { web: WebStack; template: Template } {
  const web = new WebStack(newTestApp(), 'Web', {
    stackName: stackName('dev', 'web'),
    env: { account: TEST_ACCOUNT, region: REGION },
    stage: 'dev',
    apiDomainName: API_DOMAIN,
    gatewayOrigin,
  });
  return { web, template: Template.fromStack(web) };
}

/** Id lógico de la política de cabeceras con ese nombre. */
export function idOfHeadersPolicy(template: Template, name: string): string {
  const found = template.findResources('AWS::CloudFront::ResponseHeadersPolicy', {
    Properties: { ResponseHeadersPolicyConfig: { Name: name } },
  });
  const [id] = Object.keys(found);
  if (id === undefined) throw new Error(`no response headers policy ${name}`);
  return id;
}

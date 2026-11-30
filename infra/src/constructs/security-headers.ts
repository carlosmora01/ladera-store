import { Duration } from 'aws-cdk-lib';
import {
  HeadersFrameOption,
  HeadersReferrerPolicy,
  ResponseHeadersPolicy,
  type ResponseCustomHeader,
  type ResponseHeadersCorsBehavior,
} from 'aws-cdk-lib/aws-cloudfront';
import type { Construct } from 'constructs';

import {
  API_CONTENT_SECURITY_POLICY,
  buildSiteContentSecurityPolicy,
} from '../edge/content-security-policy.js';

const HSTS_MAX_AGE = Duration.days(730);
const COMMON_CUSTOM_HEADERS: readonly ResponseCustomHeader[] = [
  {
    header: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=()',
    override: true,
  },
  { header: 'Cross-Origin-Opener-Policy', value: 'same-origin', override: true },
];

function createHeadersPolicy(
  scope: Construct,
  id: string,
  name: string,
  contentSecurityPolicy: string,
  extraHeaders: readonly ResponseCustomHeader[] = [],
  corsBehavior?: ResponseHeadersCorsBehavior,
): ResponseHeadersPolicy {
  return new ResponseHeadersPolicy(scope, id, {
    responseHeadersPolicyName: name,
    securityHeadersBehavior: {
      strictTransportSecurity: {
        accessControlMaxAge: HSTS_MAX_AGE,
        includeSubdomains: false,
        preload: false,
        override: true,
      },
      contentSecurityPolicy: { contentSecurityPolicy, override: true },
      contentTypeOptions: { override: true },
      frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
      referrerPolicy: {
        referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
        override: true,
      },
      // `0` apaga el filtro antiguo de los navegadores.
      xssProtection: { protection: false, override: true },
    },
    customHeadersBehavior: { customHeaders: [...COMMON_CUSTOM_HEADERS, ...extraHeaders] },
    corsBehavior,
  });
}

/** Cabeceras de la SPA: su CSP deja a la pasarela solo en `connect-src`. */
export function createSiteHeadersPolicy(
  scope: Construct,
  id: string,
  name: string,
  gatewayOrigin: string,
): ResponseHeadersPolicy {
  return createHeadersPolicy(scope, id, name, buildSiteContentSecurityPolicy(gatewayOrigin));
}

/** Las de la SPA más CORS abierto para leer `/openapi.json` desde un visor externo. */
export function createOpenApiHeadersPolicy(
  scope: Construct,
  id: string,
  name: string,
  gatewayOrigin: string,
): ResponseHeadersPolicy {
  return createHeadersPolicy(scope, id, name, buildSiteContentSecurityPolicy(gatewayOrigin), [], {
    accessControlAllowOrigins: ['*'],
    accessControlAllowMethods: ['GET', 'HEAD'],
    accessControlAllowHeaders: ['*'],
    accessControlAllowCredentials: false,
    originOverride: true,
  });
}

/** Cabeceras del API: CSP cerrada y `Cache-Control: no-store`. */
export function createApiHeadersPolicy(scope: Construct, id: string, name: string): ResponseHeadersPolicy {
  return createHeadersPolicy(scope, id, name, API_CONTENT_SECURITY_POLICY, [
    { header: 'Cache-Control', value: 'no-store', override: true },
  ]);
}

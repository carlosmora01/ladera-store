import { EDGE_RESOURCES, resourceName } from '../../src/config/names.js';
import { API_CONTENT_SECURITY_POLICY } from '../../src/edge/content-security-policy.js';

export const RESPONSE_HEADERS_POLICY = 'AWS::CloudFront::ResponseHeadersPolicy';

const PERMISSIONS_POLICY = {
  Header: 'Permissions-Policy',
  Value: 'camera=(), microphone=(), geolocation=(), payment=()',
  Override: true,
};
const OPENER_POLICY = { Header: 'Cross-Origin-Opener-Policy', Value: 'same-origin', Override: true };
const NO_STORE = { Header: 'Cache-Control', Value: 'no-store', Override: true };

function securityHeaders(contentSecurityPolicy: string): Record<string, unknown> {
  return {
    StrictTransportSecurity: {
      AccessControlMaxAgeSec: 63072000,
      IncludeSubdomains: false,
      Preload: false,
      Override: true,
    },
    ContentSecurityPolicy: { ContentSecurityPolicy: contentSecurityPolicy, Override: true },
    ContentTypeOptions: { Override: true },
    FrameOptions: { FrameOption: 'DENY', Override: true },
    ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
    XSSProtection: { Protection: false, Override: true },
  };
}

/** Configuración esperada de `site-headers`. */
export function siteHeadersConfig(
  contentSecurityPolicy: string,
  suffix: string = EDGE_RESOURCES.siteHeaders,
): Record<string, unknown> {
  return {
    Name: resourceName('dev', suffix),
    SecurityHeadersConfig: securityHeaders(contentSecurityPolicy),
    CustomHeadersConfig: { Items: [PERMISSIONS_POLICY, OPENER_POLICY] },
  };
}

/** Configuración esperada de las políticas del API (`api-headers` y `api-edge-headers`). */
export function apiHeadersConfig(suffix: string): Record<string, unknown> {
  return {
    Name: resourceName('dev', suffix),
    SecurityHeadersConfig: securityHeaders(API_CONTENT_SECURITY_POLICY),
    CustomHeadersConfig: { Items: [PERMISSIONS_POLICY, OPENER_POLICY, NO_STORE] },
  };
}

/** Configuración esperada de `openapi-headers`: las de la SPA más CORS abierto para `GET` y `HEAD`. */
export function openApiHeadersConfig(contentSecurityPolicy: string): Record<string, unknown> {
  return {
    ...siteHeadersConfig(contentSecurityPolicy, EDGE_RESOURCES.openapiHeaders),
    CorsConfig: {
      AccessControlAllowCredentials: false,
      AccessControlAllowHeaders: { Items: ['*'] },
      AccessControlAllowMethods: { Items: ['GET', 'HEAD'] },
      AccessControlAllowOrigins: { Items: ['*'] },
      OriginOverride: true,
    },
  };
}

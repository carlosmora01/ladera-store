// `https://host[:puerto]` en minúsculas; sin `;` ni espacios.
export const GATEWAY_ORIGIN_PATTERN = /^https:\/\/[a-z0-9.-]+(:\d+)?$/;

export const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** CSP de la SPA: todo propio, y la pasarela solo en `connect-src`. */
export function buildSiteContentSecurityPolicy(gatewayOrigin: string): string {
  if (!GATEWAY_ORIGIN_PATTERN.test(gatewayOrigin)) {
    // Mensaje fijo: no repite el valor recibido.
    throw new TypeError('The payment gateway origin must be https://host[:port], in lowercase');
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${gatewayOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

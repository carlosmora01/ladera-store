// Prueba de humo posterior al despliegue: nunca devuelve cuerpos ni valores de cabeceras.
import { WWW_SUBDOMAIN } from '../config/names.js';

export interface SmokeResult {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface SmokeInput {
  readonly siteUrl: string;
  readonly apiEndpoint: string;
  /** `https://api.<dominio>`: solo con dominio propio. */
  readonly publicApiUrl?: string;
  /** Dominio propio: comprueba que `www.` redirige a él. */
  readonly domain?: string;
  readonly fetchImpl?: typeof fetch;
  /** Límite por petición; 10 000 ms por defecto. */
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const MEDIA_TYPE = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/;

type Target = 'site' | 'api' | 'publicApi' | 'www';

interface Check {
  readonly name: string;
  readonly target: Target;
  readonly path: string;
  /** Devuelve los nombres de lo que faltó; vacío si la comprobación pasa. */
  readonly missing: (response: Response, contentType: string) => Promise<string[]> | string[];
}

const isJson = (contentType: string): boolean => contentType === 'application/json';
const isHtml = (contentType: string): boolean => contentType === 'text/html';

function requireAll(conditions: readonly (readonly [string, boolean])[]): string[] {
  return conditions.filter(([, holds]) => !holds).map(([label]) => label);
}

async function openApiMissing(response: Response, contentType: string): Promise<string[]> {
  let hasOpenApiField = false;
  try {
    const document: unknown = await response.json();
    hasOpenApiField = typeof document === 'object' && document !== null && 'openapi' in document;
  } catch {
    // No es JSON.
  }
  return requireAll([
    ['status 200', response.status === 200],
    ['JSON content type', isJson(contentType)],
    ['openapi field', hasOpenApiField],
  ]);
}

const healthMissing: Check['missing'] = (response, contentType) =>
  requireAll([
    ['status 200', response.status === 200],
    ['JSON content type', isJson(contentType)],
    ['Cache-Control no-store', (response.headers.get('cache-control') ?? '').includes('no-store')],
  ]);

// El valor codificado comprueba que la función devuelve la consulta tal como llegó.
const WWW_PATH = '/cafes/smoke-redirect?smoke=1&q=a%20b%26c';

// Las comprobaciones del dominio propio: solo corren si se pasan sus datos.
function domainChecks(input: SmokeInput): Check[] {
  const checks: Check[] = [];
  if (input.publicApiUrl !== undefined) {
    checks.push({
      name: 'public API answers on its own domain',
      target: 'publicApi',
      path: '/api/v1/health',
      missing: healthMissing,
    });
  }
  if (input.domain !== undefined) {
    const apexUrl = `https://${input.domain}${WWW_PATH}`;
    checks.push({
      name: 'www redirects to the apex',
      target: 'www',
      path: WWW_PATH,
      missing: (response) =>
        requireAll([
          ['status 301', response.status === 301],
          ['redirect to the apex with path and query', response.headers.get('location') === apexUrl],
        ]),
    });
  }
  return checks;
}

function baseUrlOf(target: Target, input: SmokeInput): string | undefined {
  switch (target) {
    case 'site':
      return input.siteUrl;
    case 'api':
      return input.apiEndpoint;
    case 'publicApi':
      return input.publicApiUrl;
    case 'www':
      return input.domain === undefined ? undefined : `https://${WWW_SUBDOMAIN}.${input.domain}`;
  }
}

const CHECKS: readonly Check[] = [
  {
    name: 'api health through CloudFront',
    target: 'site',
    path: '/api/v1/health',
    missing: healthMissing,
  },
  {
    name: 'API 404 is not the SPA',
    target: 'site',
    path: '/api/v1/smoke-unknown-route',
    missing: (response, contentType) =>
      requireAll([
        ['status 404', response.status === 404],
        ['JSON content type', isJson(contentType)],
      ]),
  },
  {
    name: 'deep link serves the SPA',
    target: 'site',
    path: '/cafes/smoke-deep-link',
    missing: (response, contentType) =>
      requireAll([
        ['status 200', response.status === 200],
        ['HTML content type', isHtml(contentType)],
      ]),
  },
  {
    name: 'home carries the security headers',
    target: 'site',
    path: '/',
    missing: (response, contentType) => {
      const policy = response.headers.get('content-security-policy') ?? '';
      return requireAll([
        ['status 200', response.status === 200],
        ['HTML content type', isHtml(contentType)],
        [
          'Strict-Transport-Security',
          (response.headers.get('strict-transport-security') ?? '').includes('max-age='),
        ],
        [
          'X-Content-Type-Options nosniff',
          response.headers.get('x-content-type-options')?.toLowerCase() === 'nosniff',
        ],
        ["CSP frame-ancestors 'none'", policy.includes("frame-ancestors 'none'")],
        ['CSP connect-src', /(^|;\s*)connect-src\s/.test(policy)],
      ]);
    },
  },
  {
    name: 'missing asset is not rewritten',
    target: 'site',
    path: '/assets/smoke-missing.js',
    missing: (response) =>
      requireAll([['status 403 or 404', response.status === 403 || response.status === 404]]),
  },
  {
    name: 'OpenAPI document is published',
    target: 'site',
    path: '/openapi.json',
    missing: openApiMissing,
  },
  {
    name: 'API refuses calls that skip CloudFront',
    target: 'api',
    path: '/api/v1/health',
    missing: (response) => requireAll([['status 403', response.status === 403]]),
  },
];

// Solo el tipo de medio, sin parámetros.
function mediaTypeOf(response: Response): string {
  const raw = response.headers.get('content-type') ?? '';
  const mediaType = (raw.split(';')[0] ?? '').trim().toLowerCase();
  return MEDIA_TYPE.test(mediaType) ? mediaType : 'unknown';
}

// Mensajes fijos: un error de red puede traer el host.
function failureDetail(error: unknown, timeoutMs: number): string {
  // Sin `instanceof`: el error puede venir de otro contexto (Jest).
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
  return name === 'TimeoutError' || name === 'AbortError'
    ? `timed out after ${String(timeoutMs)} ms`
    : 'network error';
}

function urlFor(base: string, path: string): URL | undefined {
  try {
    return new URL(path, base);
  } catch {
    return undefined;
  }
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // El cuerpo ya se consumió.
  }
}

async function runCheck(check: Check, input: SmokeInput, timeoutMs: number): Promise<SmokeResult> {
  const { name } = check;
  const base = baseUrlOf(check.target, input);
  const url = base === undefined ? undefined : urlFor(base, check.path);
  if (url === undefined) return { name, ok: false, detail: 'invalid URL' };

  try {
    const fetchImpl = input.fetchImpl ?? fetch;
    // `manual`: una redirección es un resultado.
    const response = await fetchImpl(url.href, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    try {
      const contentType = mediaTypeOf(response);
      const missing = await check.missing(response, contentType);
      const seen = `HTTP ${String(response.status)} ${contentType}`;
      return missing.length === 0
        ? { name, ok: true, detail: seen }
        : { name, ok: false, detail: `${seen}; missing: ${missing.join(', ')}` };
    } finally {
      await discardBody(response);
    }
  } catch (error) {
    return { name, ok: false, detail: failureDetail(error, timeoutMs) };
  }
}

/** Las siete comprobaciones, en orden, y las del dominio propio si se piden. Un error de red o un tiempo límite cuenta como fallo, no como excepción. */
export async function runSmokeChecks(input: SmokeInput): Promise<SmokeResult[]> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return Promise.all([...CHECKS, ...domainChecks(input)].map((check) => runCheck(check, input, timeoutMs)));
}

/** Una línea por comprobación: `ok   <nombre>` o `FAIL <nombre>: <detalle>`. */
export function formatSmokeResult(result: SmokeResult): string {
  return result.ok ? `ok   ${result.name}` : `FAIL ${result.name}: ${result.detail}`;
}

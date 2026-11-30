/** Prefijo de las llaves públicas del sandbox de la pasarela. */
export const PUBLIC_SANDBOX_KEY_PREFIX = 'pub_test_';

const VARIABLES = [
  'VITE_STORE_API',
  'VITE_API_BASE_URL',
  'VITE_PAYMENT_GATEWAY',
  'VITE_PAYMENT_GATEWAY_BASE_URL',
  'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
] as const;

type VariableName = (typeof VARIABLES)[number];
type AdapterKind = 'http' | 'fake';

export interface WebConfig {
  mode: string;
  storeApi: { kind: 'http'; baseUrl: string } | { kind: 'fake' };
  paymentGateway: { kind: 'http'; baseUrl: string; publicKey: string } | { kind: 'fake' };
}

/** Las variables inválidas, por nombre: nunca lleva un valor. */
export class InvalidWebConfig extends Error {
  override readonly name = 'InvalidWebConfig';

  constructor(readonly variables: readonly string[]) {
    super(`Invalid web configuration: ${variables.join(', ')}`);
  }
}

const DEFAULT_API_BASE_URL = '/api/v1';
const stripTrailingSlashes = (value: string): string => value.replace(/\/+$/, '');

/** La base termina en `/v1`; fuera de producción también se admite `http`. */
function parseGatewayBase(raw: string, httpsOnly: boolean): string | null {
  const base = stripTrailingSlashes(raw);
  if (!base.endsWith('/v1')) return null;
  try {
    const url = new URL(base);
    const protocolOk = url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:');
    return protocolOk && url.search === '' && url.hash === '' ? base : null;
  } catch {
    return null;
  }
}

export function parseWebConfig(env: Readonly<Record<string, unknown>>, mode: string): WebConfig {
  const production = mode === 'production';
  const invalid = new Set<VariableName>();
  const text = (name: VariableName): string => {
    const value = env[name];
    return typeof value === 'string' ? value.trim() : '';
  };

  const adapter = (name: 'VITE_STORE_API' | 'VITE_PAYMENT_GATEWAY', fallback: AdapterKind): AdapterKind => {
    const value = text(name);
    if (value === '') return fallback;
    if ((value !== 'http' && value !== 'fake') || (production && value === 'fake')) invalid.add(name);
    return value === 'http' ? 'http' : 'fake';
  };

  const storeKind = adapter('VITE_STORE_API', production ? 'http' : 'fake');
  const gatewayKind = adapter('VITE_PAYMENT_GATEWAY', storeKind);

  const rawApiBaseUrl = text('VITE_API_BASE_URL') || DEFAULT_API_BASE_URL;
  const isRelativePath = rawApiBaseUrl.startsWith('/') && !rawApiBaseUrl.startsWith('//');
  if (production && !isRelativePath) invalid.add('VITE_API_BASE_URL');
  const apiBaseUrl = stripTrailingSlashes(rawApiBaseUrl);

  let gatewayBaseUrl = '';
  const publicKey = text('VITE_PAYMENT_GATEWAY_PUBLIC_KEY');
  if (gatewayKind === 'http') {
    const base = parseGatewayBase(text('VITE_PAYMENT_GATEWAY_BASE_URL'), production);
    if (base === null) invalid.add('VITE_PAYMENT_GATEWAY_BASE_URL');
    else gatewayBaseUrl = base;
    if (!publicKey.startsWith(PUBLIC_SANDBOX_KEY_PREFIX)) invalid.add('VITE_PAYMENT_GATEWAY_PUBLIC_KEY');
  }

  if (invalid.size > 0) throw new InvalidWebConfig(VARIABLES.filter((name) => invalid.has(name)));

  return {
    mode,
    storeApi: storeKind === 'http' ? { kind: 'http', baseUrl: apiBaseUrl } : { kind: 'fake' },
    paymentGateway:
      gatewayKind === 'http' ? { kind: 'http', baseUrl: gatewayBaseUrl, publicKey } : { kind: 'fake' },
  };
}

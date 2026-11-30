import { z } from 'zod';

/** Prefijos de las llaves públicas del sandbox de la pasarela. */
export const PUBLIC_SANDBOX_KEY_PREFIXES = ['pub_test_', 'pub_stagtest_'] as const;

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
const isRelativePath = (value: string): boolean => value.startsWith('/') && !value.startsWith('//');

/** Una variable en blanco o que no es texto vale como si faltara. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined),
    schema.optional(),
  );

const envSchema = z.object({
  VITE_STORE_API: optional(z.string()),
  VITE_API_BASE_URL: optional(z.string()),
  VITE_PAYMENT_GATEWAY: optional(z.string()),
  VITE_PAYMENT_GATEWAY_BASE_URL: optional(z.string()),
  VITE_PAYMENT_GATEWAY_PUBLIC_KEY: optional(z.string()),
});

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

/** Valida las variables según el modo y las convierte en `WebConfig`. */
function configSchema(mode: string) {
  const production = mode === 'production';

  return envSchema.transform((env, ctx): WebConfig => {
    const invalid = (name: VariableName) => {
      ctx.addIssue({ code: 'custom', path: [name], message: 'Invalid variable' });
    };
    // Reporta todas las variables inválidas juntas.
    const adapter = (name: VariableName, value: string | undefined, fallback: AdapterKind): AdapterKind => {
      if (value === undefined) return fallback;
      if (value === 'http' || value === 'fake') return value;
      invalid(name);
      return fallback;
    };
    const storeKind = adapter('VITE_STORE_API', env.VITE_STORE_API, production ? 'http' : 'fake');
    const gatewayKind = adapter('VITE_PAYMENT_GATEWAY', env.VITE_PAYMENT_GATEWAY, storeKind);
    const apiBaseUrl = env.VITE_API_BASE_URL ?? DEFAULT_API_BASE_URL;
    const gatewayBaseUrl = parseGatewayBase(env.VITE_PAYMENT_GATEWAY_BASE_URL ?? '', production);
    const publicKey = env.VITE_PAYMENT_GATEWAY_PUBLIC_KEY ?? '';

    if (production && storeKind === 'fake') invalid('VITE_STORE_API');
    if (production && !isRelativePath(apiBaseUrl)) invalid('VITE_API_BASE_URL');
    if (production && gatewayKind === 'fake') invalid('VITE_PAYMENT_GATEWAY');
    // En producción la pasarela se valida siempre, aunque el adaptador sea `fake`.
    if (production || gatewayKind === 'http') {
      if (gatewayBaseUrl === null) invalid('VITE_PAYMENT_GATEWAY_BASE_URL');
      if (!PUBLIC_SANDBOX_KEY_PREFIXES.some((prefix) => publicKey.startsWith(prefix))) {
        invalid('VITE_PAYMENT_GATEWAY_PUBLIC_KEY');
      }
    }

    return {
      mode,
      storeApi:
        storeKind === 'http' ? { kind: 'http', baseUrl: stripTrailingSlashes(apiBaseUrl) } : { kind: 'fake' },
      paymentGateway:
        gatewayKind === 'http' && gatewayBaseUrl !== null
          ? { kind: 'http', baseUrl: gatewayBaseUrl, publicKey }
          : { kind: 'fake' },
    };
  });
}

export function parseWebConfig(env: Readonly<Record<string, unknown>>, mode: string): WebConfig {
  const parsed = configSchema(mode).safeParse(env);
  if (parsed.success) return parsed.data;
  const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  throw new InvalidWebConfig(VARIABLES.filter((name) => invalid.has(name)));
}

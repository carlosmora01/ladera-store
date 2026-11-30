import { z } from 'zod';

/** Configuración del API ya validada. Solo `loadAppConfig` la arma, y solo a partir de las variables de entorno. */
export interface AppConfig {
  stage: 'local' | 'dev' | 'prod';
  port: number;
  adapters: 'memory' | 'aws';
  aws: { region: string; tableName: string; dynamoDbEndpoint?: string };
  gateway: {
    mode: 'fake' | 'live';
    baseUrl?: string;
    environment: 'test' | 'prod';
    /** El `environment` que deben traer los avisos de la pasarela; por omisión, `environment`. */
    eventsEnvironment: string;
    secrets:
      | { source: 'env'; privateKey: string; integritySecret: string; eventsSecret: string }
      | { source: 'ssm'; privateKeyParam: string; integritySecretParam: string; eventsSecretParam: string };
  };
  originVerify?: { secretParam?: string; secret?: string };
}

export const DEFAULT_PORT = 3000;
export const DEFAULT_AWS_REGION = 'us-east-1';
export const DEFAULT_TABLE_NAME = 'ladera-store-local';

// Con la pasarela falsa no hay llaves reales: estos valores sirven para firmar y verificar en local.
// `loadAppConfig` no los admite en la etapa `prod`.
export const FAKE_GATEWAY_SECRETS = {
  privateKey: 'fake-gateway-private-key',
  integritySecret: 'fake-gateway-integrity-secret',
  eventsSecret: 'fake-gateway-events-secret',
} as const;

// Una variable vacía (`NOMBRE=` en un `.env`) cuenta como no definida.
const blankToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

const optionalText = z.preprocess(blankToUndefined, z.string().optional());
const optionalUrl = z.preprocess(blankToUndefined, z.url({ protocol: /^https?$/ }).optional());

function choice<const V extends readonly [string, ...string[]]>(values: V, fallback: V[number]) {
  return z.preprocess(blankToUndefined, z.enum(values).default(fallback));
}

// A diferencia del resto, un PORT vacío o no numérico es un error: nunca se convierte en 0 ni NaN.
const port = z
  .string()
  .regex(/^\d{1,5}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(65_535))
  .default(DEFAULT_PORT);

/** Las variables de entorno que lee el API, cada una validada por separado. Las reglas entre variables van en `loadAppConfig`. */
export const envSchema = z.object({
  STAGE: choice(['local', 'dev', 'prod'], 'local'),
  PORT: port,
  ADAPTERS: choice(['memory', 'aws'], 'memory'),
  AWS_REGION: optionalText,
  TABLE_NAME: optionalText,
  DYNAMODB_ENDPOINT: optionalUrl,
  PAYMENT_GATEWAY_MODE: choice(['fake', 'live'], 'fake'),
  PAYMENT_GATEWAY_BASE_URL: optionalUrl,
  PAYMENT_GATEWAY_ENVIRONMENT: choice(['test', 'prod'], 'test'),
  PAYMENT_GATEWAY_EVENTS_ENVIRONMENT: optionalText,
  PAYMENT_GATEWAY_SECRETS_SOURCE: choice(['env', 'ssm'], 'env'),
  PAYMENT_GATEWAY_PRIVATE_KEY: optionalText,
  PAYMENT_GATEWAY_INTEGRITY_SECRET: optionalText,
  PAYMENT_GATEWAY_EVENTS_SECRET: optionalText,
  PAYMENT_GATEWAY_PRIVATE_KEY_PARAM: optionalText,
  PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM: optionalText,
  PAYMENT_GATEWAY_EVENTS_SECRET_PARAM: optionalText,
  ORIGIN_VERIFY_SECRET: optionalText,
  ORIGIN_VERIFY_SECRET_PARAM: optionalText,
});

export type EnvVariables = z.output<typeof envSchema>;

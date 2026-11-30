import { z } from 'zod';

import { DEFAULT_PORT } from './app-config.constants.js';

// Una variable vacía (`NOMBRE=` en un `.env`) cuenta como no definida.
const blankToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

const optionalText = z.preprocess(blankToUndefined, z.string().optional());
const optionalUrl = z.preprocess(blankToUndefined, z.url({ protocol: /^https?$/ }).optional());

function choice<const V extends readonly [string, ...string[]]>(values: V, fallback: V[number]) {
  return z.preprocess(blankToUndefined, z.enum(values).default(fallback));
}

// Un PORT vacío o no numérico es un error.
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
  PAYMENT_GATEWAY_PUBLIC_KEY: optionalText,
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

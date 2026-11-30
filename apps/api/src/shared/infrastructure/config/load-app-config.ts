import { InvalidConfigError } from './app-config.errors.js';
import { buildAppConfig } from './app-config.rules.js';
import { envSchema } from './app-config.schema.js';
import type { AppConfig } from './app-config.types.js';
import { variablesOf } from './env-issues.mapper.js';

/** Lee y valida la configuración a partir de `process.env`; es el único lugar que interpreta el entorno. */
export function loadAppConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) throw new InvalidConfigError(variablesOf(parsed.error));

  const invalid: string[] = [];
  const config = buildAppConfig(parsed.data, invalid);
  if (invalid.length > 0) throw new InvalidConfigError(invalid);
  return config;
}

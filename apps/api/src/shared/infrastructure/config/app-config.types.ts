import type { z } from 'zod';

import type { envSchema } from './app-config.schema.js';

/** Configuración del API ya validada. Solo `loadAppConfig` la arma, y solo a partir de las variables de entorno. */
export interface AppConfig {
  stage: 'local' | 'dev' | 'prod';
  port: number;
  adapters: 'memory' | 'aws';
  aws: { region: string; tableName: string; dynamoDbEndpoint?: string };
  gateway: {
    mode: 'fake' | 'live';
    baseUrl?: string;
    /** La llave pública de la pasarela; obligatoria con `mode: 'live'`. */
    publicKey?: string;
    environment: 'test' | 'prod';
    /** El `environment` que deben traer los avisos de la pasarela; por omisión, `environment`. */
    eventsEnvironment: string;
    secrets:
      | { source: 'env'; privateKey: string; integritySecret: string; eventsSecret: string }
      | { source: 'ssm'; privateKeyParam: string; integritySecretParam: string; eventsSecretParam: string };
  };
  originVerify?: { secretParam?: string; secret?: string };
}

export type EnvVariables = z.output<typeof envSchema>;

import { existsSync } from 'node:fs';

import { AppModule } from './app.module.js';
import { JsonLogger } from './shared/adapters/out/json.logger.js';
import { loadAppConfig } from './shared/infrastructure/config/load-app-config.js';
import { createNestApp } from './shared/infrastructure/nest/create-nest-app.js';

// Servidor local. Carga `apps/api/.env` si existe (no pisa variables que ya vengan del entorno); sin él
// el API arranca con los valores por omisión. `--env-file-if-exists` de Node se descartó porque, sin
// archivo, escribe un aviso en cada arranque.
if (existsSync('.env')) process.loadEnvFile('.env');

// Único lugar que lee el entorno: lo entrega ya validado.
const config = loadAppConfig(process.env);
const logger = new JsonLogger();

const app = await createNestApp({ modules: [AppModule], swagger: true, logger });
await app.listen(config.port, '0.0.0.0');
logger.info('server listening', { port: config.port, stage: config.stage, docs: '/api/docs' });

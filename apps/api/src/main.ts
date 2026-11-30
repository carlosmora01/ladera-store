import { existsSync } from 'node:fs';

import { AppModule } from './app.module.js';
import { buildContainer } from './composition/container.js';
import { loadAppConfig } from './shared/infrastructure/config/load-app-config.js';
import { createNestApp } from './shared/infrastructure/nest/create-nest-app.js';

// Servidor local: carga `apps/api/.env` si existe, sin pisar lo que ya venga del entorno.
if (existsSync('.env')) process.loadEnvFile('.env');

// Único lugar que lee el entorno: lo entrega ya validado.
const config = loadAppConfig(process.env);
const container = await buildContainer(config);
const { logger } = container;

const app = await createNestApp({
  modules: [AppModule.register(container)],
  swagger: true,
  logger,
  ...(config.originVerify?.secret === undefined ? {} : { originVerifySecret: config.originVerify.secret }),
});
await app.listen(config.port, '0.0.0.0');
logger.info('server listening', { port: config.port, stage: config.stage, docs: '/api/docs' });

// Escribe `apps/api/openapi.json`: el documento OpenAPI de la app armada en memoria. Lo lee el despliegue y la
// generación de tipos del frontend; el CI comprueba que el archivo versionado es el que sale de aquí.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { format, resolveConfig } from 'prettier';

import { AppModule } from '../src/app.module.js';
import { buildContainer } from '../src/composition/container.js';
import type { Logger } from '../src/shared/application/ports/logger.port.js';
import { loadAppConfig } from '../src/shared/infrastructure/config/load-app-config.js';
import { createNestApp } from '../src/shared/infrastructure/nest/create-nest-app.js';
import { buildOpenApiDocument } from '../src/shared/infrastructure/nest/openapi.document.js';

const silent = (): void => undefined;
const logger: Logger = { debug: silent, info: silent, warn: silent, error: silent };

const target = fileURLToPath(new URL('../openapi.json', import.meta.url));

const container = await buildContainer(loadAppConfig({}), { logger });
const app = await createNestApp({ modules: [AppModule.register(container)], swagger: false, logger });
await app.init();
const document = buildOpenApiDocument(app);
await app.close();

const options = await resolveConfig(target);
await writeFile(target, await format(JSON.stringify(document), { ...options, filepath: target }));

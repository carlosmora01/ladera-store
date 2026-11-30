import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import { Module, type ModuleMetadata } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { DomainErrorFilter } from '../../adapters/in/http/domain-error.filter.js';
import type { Logger } from '../../application/ports/logger.port.js';

const REQUEST_ID_HEADER = 'x-request-id';
const BODY_LIMIT_BYTES = 16_384;
// Un id del cliente se acepta solo si es corto y de caracteres seguros: va a los logs y a la respuesta.
const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;
// La interfaz de Swagger solo se sirve en local; en AWS el documento OpenAPI se publica como archivo.
const SWAGGER_PATH = 'api/docs';

type ModuleImport = NonNullable<ModuleMetadata['imports']>[number];

export interface CreateNestAppOptions {
  modules: unknown[];
  // Publica el documento OpenAPI y Swagger UI en `/api/docs`.
  swagger: boolean;
  // Lo usan el filtro global de errores y el registro de cada petición.
  logger: Logger;
}

/** Respeta `x-request-id` si es seguro; si no, crea un UUID. */
function generateRequestId(request: IncomingMessage): string {
  const incoming = request.headers[REQUEST_ID_HEADER];
  return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
}

function isModuleImport(candidate: unknown): candidate is ModuleImport {
  return typeof candidate === 'function' || (typeof candidate === 'object' && candidate !== null);
}

/** Módulo raíz vacío: solo reúne los módulos que le pasa quien arranca la app. */
@Module({})
class RootModule {}

function registerRequestHooks(adapter: FastifyAdapter, logger: Logger): void {
  const fastify = adapter.getInstance();
  // Toda respuesta lleva el id con el que se atendió la petición.
  fastify.addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });
  // Una línea por petición. Solo metadatos: nunca el cuerpo, las cabeceras, la query ni la IP, y la ruta es
  // el patrón (`/api/v1/transactions/:id`), no la URL con sus valores.
  fastify.addHook('onResponse', (request, reply, done) => {
    logger.info('request completed', {
      requestId: request.id,
      method: request.method,
      route: request.routeOptions.url ?? 'unmatched',
      statusCode: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime * 10) / 10,
    });
    done();
  });
}

/** Arma la app de Nest sobre Fastify. La usan tanto el servidor local como Lambda. */
export async function createNestApp(options: CreateNestAppOptions): Promise<NestFastifyApplication> {
  const imports = options.modules.filter(isModuleImport);
  if (imports.length !== options.modules.length) {
    throw new TypeError('createNestApp: every module must be a Nest module class or dynamic module');
  }

  const adapter = new FastifyAdapter({ bodyLimit: BODY_LIMIT_BYTES, genReqId: generateRequestId });
  // `abortOnError: false`: un error al armar la app rechaza la promesa en vez de llamar a `process.exit`.
  // Nest 12 declara sus opciones como clase, pero solo tienen campos opcionales: un literal es válido.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  const app = await NestFactory.create<NestFastifyApplication>({ module: RootModule, imports }, adapter, {
    logger: false,
    abortOnError: false,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new DomainErrorFilter(options.logger));
  registerRequestHooks(adapter, options.logger);
  if (options.swagger) {
    const config = new DocumentBuilder().setTitle('Ladera Store API').setVersion('1.0').build();
    SwaggerModule.setup(SWAGGER_PATH, app, SwaggerModule.createDocument(app, config));
  }
  app.enableShutdownHooks();
  return app;
}

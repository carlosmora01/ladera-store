import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import { Module, type ModuleMetadata } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

const REQUEST_ID_HEADER = 'x-request-id';
const BODY_LIMIT_BYTES = 16_384;
// Un id del cliente se acepta solo si es corto y de caracteres seguros: va a los logs y a la respuesta.
const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;

type ModuleImport = NonNullable<ModuleMetadata['imports']>[number];

export interface CreateNestAppOptions {
  modules: unknown[];
  // Sin efecto todavía: la documentación OpenAPI se agrega cuando exista `@nestjs/swagger`.
  swagger: boolean;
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
  // Toda respuesta lleva el id con el que se atendió la petición.
  adapter.getInstance().addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });
  app.enableShutdownHooks();
  return app;
}

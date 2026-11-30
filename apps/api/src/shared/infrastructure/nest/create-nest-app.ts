import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { SwaggerModule } from '@nestjs/swagger';

import { DomainErrorFilter } from '../../adapters/in/http/domain-error.filter.js';
import { frameworkErrors } from '../../adapters/in/http/framework-errors.js';
import { OriginVerifyGuard } from '../../adapters/in/http/origin-verify.guard.js';
import { NodeHasher } from '../../adapters/out/node.hasher.js';
import { isModuleImport } from './module-import.type-guard.js';
import { BODY_LIMIT_BYTES, SWAGGER_PATH } from './nest-app.constants.js';
import type { CreateNestAppOptions } from './nest-app.types.js';
import { buildOpenApiDocument } from './openapi.document.js';
import { generateRequestId } from './request-id.generator.js';
import { registerRequestHooks } from './request.hooks.js';

/** Módulo raíz vacío: solo reúne los módulos que le pasa quien arranca la app. */
@Module({})
class RootModule {}

/** Arma la app de Nest sobre Fastify. La usan tanto el servidor local como Lambda. */
export async function createNestApp(options: CreateNestAppOptions): Promise<NestFastifyApplication> {
  const imports = options.modules.filter(isModuleImport);
  if (imports.length !== options.modules.length) {
    throw new TypeError('createNestApp: every module must be a Nest module class or dynamic module');
  }

  const adapter = new FastifyAdapter({
    bodyLimit: BODY_LIMIT_BYTES,
    genReqId: generateRequestId,
    frameworkErrors: frameworkErrors(options.logger),
  });
  // `abortOnError: false` rechaza la promesa en vez de llamar a `process.exit`.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  const app = await NestFactory.create<NestFastifyApplication>({ module: RootModule, imports }, adapter, {
    logger: false,
    abortOnError: false,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new DomainErrorFilter(options.logger));
  if (options.originVerifySecret !== undefined) {
    app.useGlobalGuards(new OriginVerifyGuard(options.originVerifySecret, new NodeHasher()));
  }
  registerRequestHooks(adapter, options.logger);
  if (options.swagger) {
    SwaggerModule.setup(SWAGGER_PATH, app, buildOpenApiDocument(app));
  }
  app.enableShutdownHooks();
  return app;
}

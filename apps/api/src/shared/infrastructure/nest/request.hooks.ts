import type { FastifyAdapter } from '@nestjs/platform-fastify';

import { logRequestCompleted } from '../../adapters/in/http/request-log.js';
import type { Logger } from '../../application/ports/logger.port.js';
import { REQUEST_ID_HEADER } from './nest-app.constants.js';

export function registerRequestHooks(adapter: FastifyAdapter, logger: Logger): void {
  const fastify = adapter.getInstance();
  // Toda respuesta lleva el id con el que se atendió la petición y `Cache-Control: no-store`.
  fastify.addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id).header('cache-control', 'no-store');
    done();
  });
  // Una línea por petición, con el patrón de la ruta (`unmatched` si ninguna coincidió).
  fastify.addHook('onResponse', (request, reply, done) => {
    logRequestCompleted(logger, request, reply, request.routeOptions.url ?? 'unmatched');
    done();
  });
}

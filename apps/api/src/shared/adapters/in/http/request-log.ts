import type { FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';

/**
 * La línea de registro de una petición terminada. Solo metadatos: nunca el cuerpo, las cabeceras, la query
 * ni la IP. `route` es el patrón de la ruta (`/api/v1/transactions/:id`) o `unmatched`, nunca la URL con
 * sus valores.
 */
export function logRequestCompleted(
  logger: Logger,
  request: FastifyRequest,
  reply: FastifyReply,
  route: string,
): void {
  logger.info('request completed', {
    requestId: request.id,
    method: request.method,
    route,
    statusCode: reply.statusCode,
    durationMs: Math.round(reply.elapsedTime * 10) / 10,
  });
}

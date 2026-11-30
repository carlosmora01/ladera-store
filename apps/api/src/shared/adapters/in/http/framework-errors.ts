import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';
import { errorBody } from './error-body.js';
import { BY_CODE, INTERNAL } from './framework-errors.constants.js';
import { logRequestCompleted } from './request-log.js';

/** Opción `frameworkErrors` de Fastify: responde con el mismo sobre de error que el filtro global. */
export function frameworkErrors(
  logger: Logger,
): (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => void {
  return (error, request, reply) => {
    const { status, code, message } = BY_CODE[error.code] ?? INTERNAL;
    if (status >= 500) {
      logger.error('unhandled error', { requestId: request.id, method: request.method, error });
    }
    void reply
      .header('x-request-id', request.id)
      .status(status)
      .send(errorBody(code, message, request.id));
    logRequestCompleted(logger, request, reply, 'unmatched');
  };
}

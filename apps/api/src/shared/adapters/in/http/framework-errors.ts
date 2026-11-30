import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';
import { errorBody } from './error-body.js';
import { logRequestCompleted } from './request-log.js';

interface Wording {
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

// Fallas de Fastify antes de elegir una ruta: URL mal escapada o parámetro demasiado largo.
const BY_CODE: Readonly<Record<string, Wording>> = {
  FST_ERR_BAD_URL: { status: 400, code: 'BAD_URL', message: 'The request URL is not valid.' },
  FST_ERR_MAX_PARAM_LENGTH: { status: 414, code: 'URI_TOO_LONG', message: 'The request URL is too long.' },
};
const INTERNAL: Wording = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong. Try again later.',
};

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

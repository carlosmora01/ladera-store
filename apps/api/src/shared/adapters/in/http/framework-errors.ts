import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';
import { errorBody } from './error-body.js';
import { logRequestCompleted } from './request-log.js';

interface Wording {
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

// Fastify falla por su cuenta antes de elegir una ruta: URL con un `%` mal escapado o un parámetro de ruta
// demasiado largo. Ahí no corren ni los hooks ni los filtros de Nest. Los textos son fijos: el mensaje
// original repite la ruta recibida.
const BY_CODE: Readonly<Record<string, Wording>> = {
  FST_ERR_BAD_URL: { status: 400, code: 'BAD_URL', message: 'The request URL is not valid.' },
  FST_ERR_MAX_PARAM_LENGTH: { status: 414, code: 'URI_TOO_LONG', message: 'The request URL is too long.' },
};
const INTERNAL: Wording = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong. Try again later.',
};

/**
 * Opción `frameworkErrors` de Fastify: responde con la misma forma de error que el filtro global, con el
 * `requestId` y la cabecera `x-request-id`, y deja la línea de registro de la petición (`unmatched`).
 */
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

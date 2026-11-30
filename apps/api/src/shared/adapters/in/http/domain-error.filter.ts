import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';
import type { DomainErrorKind } from '../../../domain/domain-error.js';
import { DomainErrorException } from './domain-error.exception.js';

interface Wording {
  readonly code: string;
  readonly message: string;
}

interface Translation extends Wording {
  readonly status: number;
  readonly details?: Readonly<Record<string, unknown>>;
}

const STATUS_BY_KIND: Readonly<Record<DomainErrorKind, number>> = {
  validation: 400,
  unauthorized: 401,
  not_found: 404,
  conflict: 409,
  unprocessable: 422,
};

// Errores del propio Nest y de Fastify: el código y el texto son fijos, nunca el mensaje original, que
// puede traer rutas, direcciones internas o piezas del cuerpo.
const WORDING_BY_STATUS: Readonly<Record<number, Wording>> = {
  400: { code: 'BAD_REQUEST', message: 'The request is not valid.' },
  401: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
  403: { code: 'FORBIDDEN', message: 'You are not allowed to do this.' },
  404: { code: 'NOT_FOUND', message: 'The route does not exist.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
  415: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'The content type is not supported.' },
  429: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Try again later.' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'The service is unavailable. Try again later.' },
};
const REJECTED: Wording = { code: 'REQUEST_REJECTED', message: 'The request could not be processed.' };
const INTERNAL: Translation = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong. Try again later.',
};
const MALFORMED_JSON: Translation = {
  status: 400,
  code: 'MALFORMED_JSON',
  message: 'The request body is not valid JSON.',
};

// Códigos de Fastify para un cuerpo JSON vacío o que no se puede leer.
const MALFORMED_JSON_CODES: ReadonlySet<string> = new Set([
  'FST_ERR_CTP_EMPTY_JSON_BODY',
  'FST_ERR_CTP_INVALID_JSON_BODY',
]);

/** Nest envuelve los errores de Fastify en una `HttpException` y deja el original en `cause`. */
function fastifyCode(exception: HttpException): string | undefined {
  const { cause } = exception;
  if (typeof cause !== 'object' || cause === null || !('code' in cause)) return undefined;
  return typeof cause.code === 'string' ? cause.code : undefined;
}

function translateHttpException(exception: HttpException): Translation {
  const status = exception.getStatus();
  const code = fastifyCode(exception);
  if (code !== undefined && MALFORMED_JSON_CODES.has(code)) return MALFORMED_JSON;
  const known = WORDING_BY_STATUS[status];
  if (known !== undefined) return { status, ...known };
  return status >= 400 && status < 500 ? { status, ...REJECTED } : INTERNAL;
}

function translate(exception: unknown): Translation {
  if (exception instanceof DomainErrorException) {
    const { code, kind, message, details } = exception.error;
    return { status: STATUS_BY_KIND[kind], code, message, ...(details === undefined ? {} : { details }) };
  }
  if (exception instanceof HttpException) return translateHttpException(exception);
  return INTERNAL;
}

/**
 * Filtro global: toda falla sale con la misma forma, `{ error: { code, message, details?, requestId } }`.
 * Un error de negocio se traduce por su `kind`; lo inesperado responde 500 genérico y su detalle va al log.
 */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const { status, code, message, details } = translate(exception);

    if (status >= 500) {
      this.logger.error('unhandled error', {
        requestId: request.id,
        method: request.method,
        error: exception,
      });
    }

    void reply.status(status).send({
      error: { code, message, ...(details === undefined ? {} : { details }), requestId: request.id },
    });
  }
}

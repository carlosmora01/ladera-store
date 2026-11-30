import { HttpException } from '@nestjs/common';

import { DomainErrorException } from './domain-error.exception.js';
import {
  INTERNAL,
  MALFORMED_JSON,
  MALFORMED_JSON_CODES,
  REJECTED,
  STATUS_BY_KIND,
  WORDING_BY_STATUS,
} from './error-translation.constants.js';
import type { Translation } from './error-translation.types.js';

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

export function translate(exception: unknown): Translation {
  if (exception instanceof DomainErrorException) {
    const { code, kind, message, details } = exception.error;
    return { status: STATUS_BY_KIND[kind], code, message, ...(details === undefined ? {} : { details }) };
  }
  if (exception instanceof HttpException) return translateHttpException(exception);
  return INTERNAL;
}

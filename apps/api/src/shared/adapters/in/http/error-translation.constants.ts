import type { DomainErrorKind } from '../../../domain/domain-error.js';
import type { Translation, Wording } from './error-translation.types.js';

export const STATUS_BY_KIND: Readonly<Record<DomainErrorKind, number>> = {
  validation: 400,
  unauthorized: 401,
  not_found: 404,
  conflict: 409,
  unprocessable: 422,
  unavailable: 503,
};

// Los errores de Nest y de Fastify llevan un código y un texto fijos.
export const WORDING_BY_STATUS: Readonly<Record<number, Wording>> = {
  400: { code: 'BAD_REQUEST', message: 'The request is not valid.' },
  401: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
  403: { code: 'FORBIDDEN', message: 'You are not allowed to do this.' },
  404: { code: 'NOT_FOUND', message: 'The route does not exist.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
  415: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'The content type is not supported.' },
  429: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Try again later.' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'The service is unavailable. Try again later.' },
};
export const REJECTED: Wording = { code: 'REQUEST_REJECTED', message: 'The request could not be processed.' };
export const INTERNAL: Translation = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong. Try again later.',
};
export const MALFORMED_JSON: Translation = {
  status: 400,
  code: 'MALFORMED_JSON',
  message: 'The request body is not valid JSON.',
};

// Códigos de Fastify para un cuerpo JSON vacío o que no se puede leer.
export const MALFORMED_JSON_CODES: ReadonlySet<string> = new Set([
  'FST_ERR_CTP_EMPTY_JSON_BODY',
  'FST_ERR_CTP_INVALID_JSON_BODY',
]);

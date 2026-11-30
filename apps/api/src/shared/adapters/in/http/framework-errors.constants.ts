import type { Wording } from './framework-errors.types.js';

// Fallas de Fastify antes de elegir una ruta: URL mal escapada o parámetro demasiado largo.
export const BY_CODE: Readonly<Record<string, Wording>> = {
  FST_ERR_BAD_URL: { status: 400, code: 'BAD_URL', message: 'The request URL is not valid.' },
  FST_ERR_MAX_PARAM_LENGTH: { status: 414, code: 'URI_TOO_LONG', message: 'The request URL is too long.' },
};
export const INTERNAL: Wording = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong. Try again later.',
};

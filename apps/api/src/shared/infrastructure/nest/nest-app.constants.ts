export const REQUEST_ID_HEADER = 'x-request-id';
export const BODY_LIMIT_BYTES = 16_384;
// Un `x-request-id` del cliente se acepta si es corto y de caracteres seguros.
export const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;
// La interfaz de Swagger.
export const SWAGGER_PATH = 'api/docs';

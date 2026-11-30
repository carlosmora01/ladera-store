export const REDACTED = '[redacted]';
export const CIRCULAR = '[circular]';

// Campos que nunca se escriben: datos personales y secretos. Se compara la clave en minúsculas y sin `_` ni `-`,
// completa o por su final (`customer_email`, `acceptanceToken`).
export const SENSITIVE_SUFFIXES: readonly string[] = [
  'email',
  'fullname',
  'phone',
  'phonenumber',
  'address',
  'token',
  'privatekey',
  'apikey',
  'secret',
  'password',
  'authorization',
  'cookie',
  'acceptpersonalauth',
];

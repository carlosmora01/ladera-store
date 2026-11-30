// Error de negocio como dato: viaja por el carril `Err` del Result. El adaptador HTTP lo traduce a un
// estado según `kind`; el `code` es estable y lo consume el cliente.

export type DomainErrorKind = 'validation' | 'not_found' | 'conflict' | 'unprocessable' | 'unauthorized';

export interface DomainError<C extends string = string> {
  readonly code: C;
  readonly kind: DomainErrorKind;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export function domainError<C extends string>(
  code: C,
  kind: DomainErrorKind,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): DomainError<C> {
  return details === undefined ? { code, kind, message } : { code, kind, message, details };
}

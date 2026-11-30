// Un error de negocio como dato: viaja por el carril `Err`; `code` es estable y `kind` decide el estado HTTP.

export type DomainErrorKind =
  'validation' | 'not_found' | 'conflict' | 'unprocessable' | 'unauthorized' | 'unavailable';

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

import type { DomainError } from '../../../domain/domain-error.js';

/** Lleva un error de negocio hasta el filtro global, que lo traduce a la respuesta HTTP. */
export class DomainErrorException extends Error {
  constructor(readonly error: DomainError) {
    super(error.message);
    this.name = 'DomainErrorException';
  }
}

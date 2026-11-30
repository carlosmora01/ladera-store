// La referencia de una transacción: `LAD-` y diez símbolos en base 32 de Crockford (sin I, L, O ni U, que
// se confunden con 1, 0 y V), por ejemplo `LAD-7K2Q9DXM4P`. Es lo que recibe la pasarela y lo que la
// persona escribe en «Mi pedido». Crockford no distingue mayúsculas, así que se acepta en minúsculas y se
// guarda en mayúsculas.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';

export const REFERENCE_PREFIX = 'LAD-';
export const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const REFERENCE_SUFFIX_LENGTH = 10;

const PATTERN = new RegExp(
  `^${REFERENCE_PREFIX}[${REFERENCE_ALPHABET}]{${String(REFERENCE_SUFFIX_LENGTH)}}$`,
);

export class Reference {
  private constructor(readonly value: string) {}

  static parse(raw: string): Result<Reference, InvalidOrder> {
    const candidate = raw.trim().toUpperCase();
    if (!PATTERN.test(candidate)) {
      return err(invalidOrder('reference', `The reference must look like ${REFERENCE_PREFIX}7K2Q9DXM4P.`));
    }
    return ok(new Reference(candidate));
  }

  equals(other: Reference): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}

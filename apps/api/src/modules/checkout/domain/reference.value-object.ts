// `LAD-` y diez símbolos en base 32 de Crockford; se acepta en minúsculas y se guarda en mayúsculas.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';
import { REFERENCE_PATTERN, REFERENCE_PREFIX } from './reference.constants.js';

export class Reference {
  private constructor(readonly value: string) {}

  static parse(raw: string): Result<Reference, InvalidOrder> {
    const candidate = raw.trim().toUpperCase();
    if (!REFERENCE_PATTERN.test(candidate)) {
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

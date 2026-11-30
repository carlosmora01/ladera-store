import type { DomainError } from '../../../domain/domain-error.js';
import type { Result } from '../../../domain/result.js';
import { DomainErrorException } from './domain-error.exception.js';

/** Un `Ok` entrega su valor; un `Err` lanza y el filtro global lo traduce según su `kind`. */
export function respond<T>(result: Result<T, DomainError>): T {
  if (result.ok) return result.value;
  throw new DomainErrorException(result.error);
}

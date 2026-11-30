import type { DomainError } from '../../../domain/domain-error.js';
import type { Result } from '../../../domain/result.js';
import { DomainErrorException } from './domain-error.exception.js';

/**
 * De `Result` a respuesta HTTP en un solo lugar: un `Ok` entrega su valor para que Nest responda con el
 * estado de la ruta; un `Err` lanza y el filtro global lo traduce según su `kind`.
 */
export function respond<T>(result: Result<T, DomainError>): T {
  if (result.ok) return result.value;
  throw new DomainErrorException(result.error);
}

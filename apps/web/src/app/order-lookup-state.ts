import type { Transaction } from '../domain/transaction';
import type { ApiError } from '../store/api';
import type { OrderLookupState } from '../ui/order/OrderPage';

/** Lo que una consulta de RTK Query le dice a la pantalla; `isFetching` no entra: el sondeo no es una búsqueda. */
export interface LookupResult {
  currentData?: Transaction | undefined;
  error?: unknown;
  isFetching: boolean;
}

const isApiError = (error: unknown): error is ApiError =>
  typeof error === 'object' && error !== null && 'kind' in error;

export const isNotFound = (error: unknown): boolean =>
  isApiError(error) && error.kind === 'api' && error.code === 'TRANSACTION_NOT_FOUND';

/**
 * Un pedido encontrado se queda aunque el sondeo falle o se repita; solo una búsqueda nueva, sin datos todavía,
 * es «cargando».
 */
export function toLookupState(hasQuery: boolean, result: LookupResult): OrderLookupState {
  if (!hasQuery) return { kind: 'idle' };
  if (result.currentData) return { kind: 'found', transaction: result.currentData };
  if (result.error !== undefined) return { kind: isNotFound(result.error) ? 'missing' : 'error' };
  return { kind: result.isFetching ? 'loading' : 'idle' };
}

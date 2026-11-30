import type { Transaction } from '../domain/transaction';
import type { ApiError } from '../store/api';
import type { OrderLookupState } from '../ui/order/OrderPage';

/** Lo que una consulta de RTK Query le dice a la pantalla. */
export interface LookupResult {
  currentData?: Transaction | undefined;
  error?: unknown;
  isFetching: boolean;
}

const isApiError = (error: unknown): error is ApiError =>
  typeof error === 'object' && error !== null && 'kind' in error;

/** Un id o una referencia mal formados cuentan como un pago que no existe. */
export const isNotFound = (error: unknown): boolean =>
  isApiError(error) &&
  error.kind === 'api' &&
  (error.code === 'TRANSACTION_NOT_FOUND' || error.code === 'VALIDATION_FAILED');

/** Un pedido encontrado se queda aunque el sondeo falle; solo una búsqueda sin datos es «cargando». */
export function toLookupState(hasQuery: boolean, result: LookupResult): OrderLookupState {
  if (!hasQuery) return { kind: 'idle' };
  if (result.currentData) return { kind: 'found', transaction: result.currentData };
  if (result.error !== undefined) return { kind: isNotFound(result.error) ? 'missing' : 'error' };
  return { kind: result.isFetching ? 'loading' : 'idle' };
}

// Errores de negocio de checkout: valores que viajan por el carril Err. Los mensajes van en inglés (los
// lee quien programa contra el API); la SPA muestra su propio texto según el `code`.
import { domainError, type DomainError } from '../../../shared/domain/domain-error.js';

export type InvalidOrder = DomainError<'INVALID_ORDER'>;
/** Un dato del pedido no cumple una regla; `details.field` dice cuál. */
export function invalidOrder(field: string, message: string): InvalidOrder {
  return domainError('INVALID_ORDER', 'validation', message, { field });
}

export type ProductNotFound = DomainError<'PRODUCT_NOT_FOUND'>;
export function productNotFound(productId: string): ProductNotFound {
  return domainError('PRODUCT_NOT_FOUND', 'not_found', 'The coffee does not exist.', { productId });
}

export interface StockShortage {
  readonly productId: string;
  readonly available: number;
}

export type OutOfStock = DomainError<'OUT_OF_STOCK'>;
export function outOfStock(shortages: readonly StockShortage[]): OutOfStock {
  return domainError('OUT_OF_STOCK', 'conflict', 'Some coffees do not have enough bags.', { shortages });
}

export type AmountMismatch = DomainError<'AMOUNT_MISMATCH'>;
/** El total cambió desde que la persona vio el resumen; `quote` es la cotización nueva, ya como datos. */
export function amountMismatch(quote: Readonly<Record<string, unknown>>): AmountMismatch {
  return domainError('AMOUNT_MISMATCH', 'conflict', 'The total changed since the quote was shown.', {
    quote,
  });
}

export type IdempotencyKeyReused = DomainError<'IDEMPOTENCY_KEY_REUSED'>;
export function idempotencyKeyReused(): IdempotencyKeyReused {
  return domainError(
    'IDEMPOTENCY_KEY_REUSED',
    'unprocessable',
    'The Idempotency-Key was already used with a different request.',
  );
}

export type TransactionNotFound = DomainError<'TRANSACTION_NOT_FOUND'>;
export function transactionNotFound(): TransactionNotFound {
  return domainError('TRANSACTION_NOT_FOUND', 'not_found', 'The transaction does not exist.');
}

export type InvalidTransition = DomainError<'INVALID_TRANSITION'>;
/** Solo de uso interno: un cambio de estado que la máquina de estados no permite. */
export function invalidTransition(from: string, to: string): InvalidTransition {
  return domainError('INVALID_TRANSITION', 'conflict', `A ${from} transaction cannot become ${to}.`, {
    from,
    to,
  });
}

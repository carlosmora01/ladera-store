import { domainError, type DomainError } from '../../../shared/domain/domain-error.js';

export type ProductNotFound = DomainError<'PRODUCT_NOT_FOUND'>;
export function productNotFound(productId: string): ProductNotFound {
  return domainError('PRODUCT_NOT_FOUND', 'not_found', 'The coffee does not exist.', { productId });
}

export type InvalidStockLine = DomainError<'INVALID_STOCK_LINE'>;
export function invalidStockLine(productId: string): InvalidStockLine {
  return domainError(
    'INVALID_STOCK_LINE',
    'validation',
    'Each stock line needs a distinct coffee and a positive whole quantity.',
    { productId },
  );
}

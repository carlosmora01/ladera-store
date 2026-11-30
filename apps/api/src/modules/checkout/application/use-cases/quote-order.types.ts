import type { InvalidOrder, OutOfStock, ProductNotFound } from '../../domain/checkout.errors.js';

export interface OrderItemInput {
  readonly productId: string;
  readonly quantity: number;
}

export type QuoteOrderError = InvalidOrder | ProductNotFound | OutOfStock;

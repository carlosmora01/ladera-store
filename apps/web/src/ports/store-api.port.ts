import type { CartLine } from '../domain/cart';
import type { Product } from '../domain/catalog';
import type { LegalTerms, OrderQuery, PlaceOrderRequest, Quote } from '../domain/checkout';
import type { Transaction } from '../domain/transaction';

export interface PlacedOrder {
  transaction: Transaction;
  replayed: boolean;
}

export interface StoreApi {
  listProducts(signal?: AbortSignal): Promise<Product[]>;
  quoteOrder(items: readonly CartLine[], signal?: AbortSignal): Promise<Quote>;
  /** Los contratos de la pasarela con tokens de aceptación nuevos en cada llamada. */
  getLegalTerms(signal?: AbortSignal): Promise<LegalTerms>;
  placeOrder(request: PlaceOrderRequest, idempotencyKey: string, signal?: AbortSignal): Promise<PlacedOrder>;
  getTransaction(transactionId: string, signal?: AbortSignal): Promise<Transaction>;
  lookUpTransaction(query: OrderQuery, signal?: AbortSignal): Promise<Transaction>;
}

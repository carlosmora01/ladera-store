import type { CartLine } from '../domain/cart';
import type { Product } from '../domain/catalog';
import type { OrderQuery, PlaceOrderRequest, Quote } from '../domain/checkout';
import type { Transaction } from '../domain/transaction';

export interface PlacedOrder {
  transaction: Transaction;
  replayed: boolean;
}

export interface StoreApi {
  listProducts(signal?: AbortSignal): Promise<Product[]>;
  quoteOrder(items: readonly CartLine[], signal?: AbortSignal): Promise<Quote>;
  placeOrder(request: PlaceOrderRequest, idempotencyKey: string, signal?: AbortSignal): Promise<PlacedOrder>;
  getTransaction(transactionId: string, signal?: AbortSignal): Promise<Transaction>;
  lookUpTransaction(query: OrderQuery, signal?: AbortSignal): Promise<Transaction>;
}

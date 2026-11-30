import type { CartLine } from '../domain/cart';
import type { Product } from '../domain/catalog';
import type { OrderQuery, PlaceOrderRequest, Quote } from '../domain/checkout';
import type { Transaction } from '../domain/transaction';

export interface PlacedOrder {
  transaction: Transaction;
  replayed: boolean;
}

export interface StoreApi {
  listProducts(): Promise<Product[]>;
  quoteOrder(items: readonly CartLine[]): Promise<Quote>;
  placeOrder(request: PlaceOrderRequest, idempotencyKey: string): Promise<PlacedOrder>;
  getTransaction(transactionId: string): Promise<Transaction>;
  lookUpTransaction(query: OrderQuery): Promise<Transaction>;
}

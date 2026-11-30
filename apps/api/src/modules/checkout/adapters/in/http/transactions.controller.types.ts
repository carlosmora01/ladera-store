import type { GetTransaction } from '../../../application/use-cases/get-transaction.use-case.js';
import type { LookUpTransaction } from '../../../application/use-cases/look-up-transaction.use-case.js';
import type { PlaceOrder } from '../../../application/use-cases/place-order.use-case.js';

export interface TransactionsUseCases {
  readonly placeOrder: PlaceOrder;
  readonly getTransaction: GetTransaction;
  readonly lookUpTransaction: LookUpTransaction;
}

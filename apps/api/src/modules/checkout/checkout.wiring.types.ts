import type { Clock } from '../../shared/application/ports/clock.port.js';
import type { Hasher } from '../../shared/application/ports/hasher.port.js';
import type { IdGenerator } from '../../shared/application/ports/id-generator.port.js';
import type { Logger } from '../../shared/application/ports/logger.port.js';
import type { UnitOfWork } from '../../shared/application/ports/unit-of-work.port.js';
import type { CustomerRepository } from './application/ports/customer-repository.port.js';
import type { Notifier } from './application/ports/notifier.port.js';
import type { PaymentGateway } from './application/ports/payment-gateway.port.js';
import type { ProductCatalog } from './application/ports/product-catalog.port.js';
import type { ReferenceGenerator } from './application/ports/reference-generator.port.js';
import type { StockReservations } from './application/ports/stock-reservations.port.js';
import type { TransactionRepository } from './application/ports/transaction-repository.port.js';
import type { GetTransaction } from './application/use-cases/get-transaction.use-case.js';
import type { LookUpTransaction } from './application/use-cases/look-up-transaction.use-case.js';
import type { PlaceOrder } from './application/use-cases/place-order.use-case.js';
import type { QuoteOrder } from './application/use-cases/quote-order.use-case.js';
import type { ReconcilePendingTransactions } from './application/use-cases/reconcile-pending-transactions.use-case.js';
import type { SettleTransaction } from './application/use-cases/settle-transaction.use-case.js';

/** Lo que el módulo guarda y genera por su cuenta. */
export interface CheckoutAdapters {
  readonly transactionRepository: TransactionRepository;
  readonly customerRepository: CustomerRepository;
  readonly referenceGenerator: ReferenceGenerator;
}

/** Los adaptadores del módulo más lo que le presta la composición: el catálogo, la pasarela y lo compartido. */
export interface CheckoutDependencies extends CheckoutAdapters {
  readonly productCatalog: ProductCatalog;
  readonly stockReservations: StockReservations;
  readonly paymentGateway: PaymentGateway;
  /** Por omisión solo registra cada resolución. */
  readonly notifier?: Notifier;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly hasher: Hasher;
  readonly logger: Logger;
}

export interface CheckoutUseCases {
  readonly quoteOrder: QuoteOrder;
  readonly placeOrder: PlaceOrder;
  readonly getTransaction: GetTransaction;
  readonly lookUpTransaction: LookUpTransaction;
  readonly settleTransaction: SettleTransaction;
  readonly reconcilePendingTransactions: ReconcilePendingTransactions;
}

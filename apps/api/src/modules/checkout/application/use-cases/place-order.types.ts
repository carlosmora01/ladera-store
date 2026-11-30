import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { Hasher } from '../../../../shared/application/ports/hasher.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unit-of-work.port.js';
import type {
  AmountMismatch,
  IdempotencyKeyReused,
  InvalidOrder,
  OutOfStock,
  ProductNotFound,
} from '../../domain/checkout.errors.js';
import type { CustomerContact } from '../../domain/customer-contact.value-object.js';
import type { Quote } from '../../domain/quote.value-object.js';
import type { ShippingAddress } from '../../domain/shipping-address.value-object.js';
import type { Transaction } from '../../domain/transaction.entity.js';
import type { CustomerRepository } from '../ports/customer-repository.port.js';
import type { PaymentGateway } from '../ports/payment-gateway.port.js';
import type { ReferenceGenerator } from '../ports/reference-generator.port.js';
import type { StockReservations } from '../ports/stock-reservations.port.js';
import type { StoredTransaction, TransactionRepository } from '../ports/transaction-repository.port.js';
import type { OwnerTransactionView } from '../views/transaction.view.types.js';
import type { OrderItemInput } from './quote-order.types.js';
import type { QuoteOrder } from './quote-order.use-case.js';
import type { SettleTransaction } from './settle-transaction.use-case.js';

export interface PlaceOrderInput {
  readonly idempotencyKey: string;
  readonly items: readonly OrderItemInput[];
  readonly expectedTotalInCents: number;
  readonly customer: { readonly fullName: string; readonly email: string; readonly phone: string };
  readonly shipping: {
    readonly address: string;
    readonly addressDetail?: string;
    readonly city: string;
    readonly region: string;
  };
  readonly payment: {
    readonly cardToken: string;
    readonly installments: number;
    readonly acceptanceToken: string;
    readonly personalAuthToken: string;
  };
}

export interface PlaceOrderOutput {
  readonly transaction: OwnerTransactionView;
  readonly replayed: boolean;
}

export type PlaceOrderError =
  InvalidOrder | ProductNotFound | OutOfStock | AmountMismatch | IdempotencyKeyReused;

export interface PlaceOrderDeps {
  readonly quoteOrder: QuoteOrder;
  readonly settle: SettleTransaction;
  readonly transactions: TransactionRepository;
  readonly customers: CustomerRepository;
  readonly stock: StockReservations;
  readonly gateway: PaymentGateway;
  readonly references: ReferenceGenerator;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly hasher: Hasher;
  readonly logger: Logger;
}

export interface Draft {
  readonly contact: CustomerContact;
  readonly shipping: ShippingAddress;
  readonly quote: Quote;
}

export type Committed =
  | { readonly kind: 'placed'; readonly transaction: Transaction }
  | { readonly kind: 'replayed'; readonly stored: StoredTransaction };

export type CommitError = InvalidOrder | OutOfStock | IdempotencyKeyReused;

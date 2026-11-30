import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { Hasher } from '../../../../shared/application/ports/hasher.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { UnitOfWork, WriteConflict } from '../../../../shared/application/ports/unit-of-work.port.js';
import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import {
  amountMismatch,
  idempotencyKeyReused,
  outOfStock,
  type AmountMismatch,
  type IdempotencyKeyReused,
  type InvalidOrder,
  type OutOfStock,
  type ProductNotFound,
  type StockShortage,
} from '../../domain/checkout.errors.js';
import { IDEMPOTENCY_TTL_MS } from '../../domain/checkout.constants.js';
import { CustomerContact } from '../../domain/customer-contact.value-object.js';
import type { Quote } from '../../domain/quote.value-object.js';
import { Reference } from '../../domain/reference.value-object.js';
import { ShippingAddress } from '../../domain/shipping-address.value-object.js';
import { Transaction } from '../../domain/transaction.entity.js';
import { requestFingerprint } from '../request-fingerprint.js';
import type { CustomerRepository } from '../ports/customer-repository.port.js';
import type { ChargeOutcome, ChargeRequest, PaymentGateway } from '../ports/payment-gateway.port.js';
import type { ReferenceGenerator } from '../ports/reference-generator.port.js';
import { STOCK_TAG_PREFIX, type StockReservations } from '../ports/stock-reservations.port.js';
import {
  TRANSACTION_WRITE_TAGS,
  type StoredTransaction,
  type TransactionRepository,
} from '../ports/transaction-repository.port.js';
import { toQuoteView } from '../views/quote.view.js';
import { toOwnerTransactionView, type OwnerTransactionView } from '../views/transaction.view.js';
import type { OrderItemInput, QuoteOrder } from './quote-order.use-case.js';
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

/** Lo que ve el comprador cuando la pasarela rechaza el cobro; el motivo de la pasarela va al log. */
export const PAYMENT_NOT_ACCEPTED = 'The payment was not accepted, so no charge was made.';

interface Draft {
  readonly contact: CustomerContact;
  readonly shipping: ShippingAddress;
  readonly quote: Quote;
}

type Committed =
  | { readonly kind: 'placed'; readonly transaction: Transaction }
  | { readonly kind: 'replayed'; readonly stored: StoredTransaction };

type CommitError = InvalidOrder | OutOfStock | IdempotencyKeyReused;

/** Crea la transacción PENDING, aparta el stock y cobra. La misma clave y el mismo cuerpo devuelven la misma. */
export class PlaceOrder {
  constructor(private readonly deps: PlaceOrderDeps) {}

  execute(input: PlaceOrderInput): AsyncResult<PlaceOrderOutput, PlaceOrderError> {
    const requestHash = this.fingerprint(input);
    // Si la clave ya existe, responde con su transacción sin cotizar.
    return AsyncResult.from(this.findReplay(input.idempotencyKey, requestHash)).andThen<
      PlaceOrderOutput,
      PlaceOrderError
    >((existing) =>
      existing === null
        ? this.placeNew(input, requestHash)
        : AsyncResult.ok({ transaction: toOwnerTransactionView(existing), replayed: true }),
    );
  }

  private placeNew(
    input: PlaceOrderInput,
    requestHash: string,
  ): AsyncResult<PlaceOrderOutput, PlaceOrderError> {
    return AsyncResult.from(this.draft(input))
      .andThen((draft) => ensureExpectedTotal(draft, input.expectedTotalInCents))
      .andThen((draft) => this.commit(draft, input, requestHash, 1))
      .andThen((committed) => this.charge(committed, input.payment));
  }

  /** La transacción de esa clave si el cuerpo es el mismo, `null` si la clave es nueva. */
  private async findReplay(
    key: string,
    requestHash: string,
  ): Promise<Result<StoredTransaction | null, IdempotencyKeyReused>> {
    const known = await this.deps.transactions.findIdempotency(key, this.deps.clock.now());
    if (known === null) return ok(null);
    if (known.requestHash !== requestHash) return err(idempotencyKeyReused());
    const stored = await this.deps.transactions.findById(known.transactionId);
    if (stored === null) throw new Error('An idempotency key points to a transaction that does not exist.');
    return ok(stored);
  }

  private async draft(
    input: PlaceOrderInput,
  ): Promise<Result<Draft, InvalidOrder | ProductNotFound | OutOfStock>> {
    const contact = CustomerContact.create(input.customer);
    if (!contact.ok) return contact;
    const shipping = ShippingAddress.create(input.shipping);
    if (!shipping.ok) return shipping;
    const quote = await this.deps.quoteOrder.calculate(input.items);
    if (!quote.ok) return quote;
    return ok({ contact: contact.value, shipping: shipping.value, quote: quote.value });
  }

  private async commit(
    draft: Draft,
    input: PlaceOrderInput,
    requestHash: string,
    attempt: number,
  ): Promise<Result<Committed, CommitError>> {
    const now = this.deps.clock.now();
    const placed = Transaction.place({
      id: this.deps.ids.next(),
      reference: this.freshReference(),
      quote: draft.quote,
      customer: { ...draft.contact, customerId: this.customerIdOf(draft.contact.email) },
      shipping: draft.shipping,
      installments: input.payment.installments,
      now,
    });
    if (!placed.ok) return placed;
    const transaction = placed.value;

    const batch = this.deps.unitOfWork.begin();
    this.deps.stock.stageReserve(
      batch,
      transaction.quote.lines.map(({ productId, quantity }) => ({ productId, quantity })),
    );
    this.deps.transactions.stagePlacement(batch, {
      transaction,
      idempotency: {
        key: input.idempotencyKey,
        requestHash,
        expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
      },
    });
    this.deps.customers.stageUpsert(batch, {
      customerId: transaction.customer.customerId,
      email: draft.contact.email,
      fullName: draft.contact.fullName,
      phone: draft.contact.phone,
      at: now,
    });
    const result = await batch.commit();
    if (result.ok) return ok({ kind: 'placed', transaction });

    const { conflicts } = result.error;
    const tags = conflicts.map(({ tag }) => tag);
    // Otra petición con la misma clave ganó la carrera: se responde como repetición.
    if (tags.includes(TRANSACTION_WRITE_TAGS.idempotency))
      return this.lostRace(input.idempotencyKey, requestHash);
    if (tags.includes(TRANSACTION_WRITE_TAGS.reference)) {
      if (attempt > 1) throw new Error('Two generated references in a row were already taken.');
      return this.commit(draft, input, requestHash, attempt + 1);
    }
    const shortages = shortagesIn(conflicts);
    if (shortages.length > 0 && shortages.length === conflicts.length) return err(outOfStock(shortages));
    throw new Error(`Unexpected write conflict: ${tags.join(', ')}`);
  }

  private async lostRace(key: string, requestHash: string): Promise<Result<Committed, IdempotencyKeyReused>> {
    const existing = await this.findReplay(key, requestHash);
    if (!existing.ok) return existing;
    if (existing.value === null) throw new Error('An idempotency key conflicted but is not stored.');
    return ok({ kind: 'replayed', stored: existing.value });
  }

  private async charge(
    committed: Committed,
    payment: PlaceOrderInput['payment'],
  ): Promise<Result<PlaceOrderOutput, never>> {
    if (committed.kind === 'replayed')
      return ok({ transaction: toOwnerTransactionView(committed.stored), replayed: true });
    const { transaction } = committed;
    const outcome = await this.deps.gateway.charge(chargeRequestOf(transaction, payment));
    const stored = await this.afterCharge(transaction, outcome);
    return ok({ transaction: toOwnerTransactionView(stored), replayed: false });
  }

  private async afterCharge(transaction: Transaction, outcome: ChargeOutcome): Promise<StoredTransaction> {
    const reference = transaction.reference.value;
    if (outcome.kind === 'unknown') return this.reload(transaction.id);
    if (outcome.kind === 'rejected') {
      this.deps.logger.warn('the payment gateway rejected the charge', {
        transactionId: transaction.id,
        reference,
        reason: outcome.reason,
      });
      const { stored } = await this.found(
        this.deps.settle.resolve({
          reference,
          status: 'ERROR',
          closedBy: 'store',
          reason: PAYMENT_NOT_ACCEPTED,
        }),
      );
      return stored;
    }
    const { chargeId, status, card } = outcome;
    if (status === 'PENDING') return this.found(this.deps.settle.recordCharge({ reference, chargeId, card }));
    const { stored } = await this.found(this.deps.settle.resolve({ reference, chargeId, status, card }));
    return stored;
  }

  private async found<T>(result: AsyncResult<T, unknown>): Promise<T> {
    const settled = await result;
    if (!settled.ok) throw new Error('The transaction that was just placed does not exist.');
    return settled.value;
  }

  private async reload(id: string): Promise<StoredTransaction> {
    const stored = await this.deps.transactions.findById(id);
    if (stored === null) throw new Error('The transaction that was just placed does not exist.');
    return stored;
  }

  private freshReference(): Reference {
    const reference = Reference.parse(this.deps.references.next());
    if (!reference.ok) throw new Error('The reference generator produced an invalid reference.');
    return reference.value;
  }

  private customerIdOf(email: string): string {
    return `CUS-${this.deps.hasher.sha256Hex(email).slice(0, 20)}`;
  }

  /** La huella del pedido: todo menos la clave y los tokens de un solo uso. */
  private fingerprint(input: PlaceOrderInput): string {
    const { items, expectedTotalInCents, customer, shipping, payment } = input;
    return requestFingerprint(this.deps.hasher, {
      items,
      expectedTotalInCents,
      customer,
      shipping,
      payment: { installments: payment.installments },
    });
  }
}

function ensureExpectedTotal(draft: Draft, expectedTotalInCents: number): Result<Draft, AmountMismatch> {
  return draft.quote.total.amountInCents === expectedTotalInCents
    ? ok(draft)
    : err(amountMismatch({ ...toQuoteView(draft.quote) }));
}

function shortagesIn(conflicts: WriteConflict['conflicts']): StockShortage[] {
  return conflicts.flatMap(({ tag, current }) => {
    if (!tag.startsWith(STOCK_TAG_PREFIX)) return [];
    const available = current?.stock;
    return [
      {
        productId: tag.slice(STOCK_TAG_PREFIX.length),
        available: typeof available === 'number' ? available : 0,
      },
    ];
  });
}

function chargeRequestOf(transaction: Transaction, payment: PlaceOrderInput['payment']): ChargeRequest {
  const { email, fullName, phone } = transaction.customer;
  return {
    reference: transaction.reference.value,
    amountInCents: transaction.quote.total.amountInCents,
    customer: { email, fullName, phone },
    cardToken: payment.cardToken,
    installments: transaction.installments,
    acceptanceToken: payment.acceptanceToken,
    personalAuthToken: payment.personalAuthToken,
  };
}

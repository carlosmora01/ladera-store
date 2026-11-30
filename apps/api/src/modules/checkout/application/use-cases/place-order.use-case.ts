import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { IDEMPOTENCY_TTL_MS } from '../../domain/checkout.constants.js';
import {
  idempotencyKeyReused,
  outOfStock,
  type IdempotencyKeyReused,
  type InvalidOrder,
  type OutOfStock,
  type ProductNotFound,
} from '../../domain/checkout.errors.js';
import { CustomerContact } from '../../domain/customer-contact.value-object.js';
import { Reference } from '../../domain/reference.value-object.js';
import { ShippingAddress } from '../../domain/shipping-address.value-object.js';
import { Transaction } from '../../domain/transaction.entity.js';
import { requestFingerprint } from '../request-fingerprint.js';
import type { ChargeOutcome } from '../ports/payment-gateway.port.js';
import { TRANSACTION_WRITE_TAGS } from '../ports/transaction-repository.constants.js';
import type { StoredTransaction } from '../ports/transaction-repository.port.js';
import { toOwnerTransactionView } from '../views/transaction.view.js';
import { PAYMENT_NOT_ACCEPTED } from './place-order.constants.js';
import { chargeRequestOf, shortagesIn } from './place-order.mapper.js';
import { ensureExpectedTotal } from './place-order.rules.js';
import type {
  CommitError,
  Committed,
  Draft,
  PlaceOrderDeps,
  PlaceOrderError,
  PlaceOrderInput,
  PlaceOrderOutput,
} from './place-order.types.js';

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

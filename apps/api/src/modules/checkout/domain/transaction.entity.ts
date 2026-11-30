// La transacción de un pedido: nace PENDING con la cotización congelada y se resuelve a un estado final
// según lo que diga la pasarela. Es inmutable: cada cambio devuelve una transacción nueva y sube la
// `version`, que es la que condiciona la escritura frente a la concurrencia (empieza en 1). Además lleva
// la cuenta del stock (`stockReserved`) para devolver solo las bolsas que de verdad tiene apartadas.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { INSTALLMENTS } from './checkout.constants.js';
import { invalidOrder, type InvalidOrder, type InvalidTransition } from './checkout.errors.js';
import type { CustomerContact } from './customer-contact.value-object.js';
import { Quote, type QuoteSnapshot } from './quote.value-object.js';
import { Reference } from './reference.value-object.js';
import type { ShippingAddress } from './shipping-address.value-object.js';
import {
  decideSettlement,
  type ClosedBy,
  type SettleOutcome,
  type SettlementEffects,
  type TransactionStatus,
} from './transaction-settlement.policy.js';

export type { ClosedBy, SettleOutcome, SettlementEffects, TransactionStatus };

/** Quien compra, con el id que le asigna el caso de uso a partir del correo normalizado. */
export type TransactionCustomer = CustomerContact & { readonly customerId: string };

/** La franquicia y los últimos 4 dígitos de la tarjeta, si la pasarela los informa. */
export interface CardSummary {
  readonly brand: string;
  readonly last4: string;
}

export type Settlement =
  | { readonly kind: 'unchanged'; readonly transaction: Transaction }
  | { readonly kind: 'changed'; readonly transaction: Transaction; readonly effects: SettlementEffects };

/** La transacción como datos planos, para guardarla y reconstruirla. */
export interface TransactionSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly status: TransactionStatus;
  readonly closedBy: ClosedBy | null;
  readonly quote: QuoteSnapshot;
  readonly customer: TransactionCustomer;
  readonly shipping: ShippingAddress;
  readonly installments: number;
  readonly chargeId: string | null;
  readonly card: CardSummary | null;
  readonly reason: string | null;
  /** Si tiene stock apartado: sí al crearla; no al devolverlo, o si un pago tardío no encontró stock. */
  readonly stockReserved: boolean;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

interface TransactionState {
  readonly id: string;
  readonly reference: Reference;
  readonly status: TransactionStatus;
  readonly closedBy: ClosedBy | null;
  readonly quote: Quote;
  readonly customer: TransactionCustomer;
  readonly shipping: ShippingAddress;
  readonly installments: number;
  readonly chargeId: string | null;
  readonly card: CardSummary | null;
  readonly reason: string | null;
  readonly stockReserved: boolean;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export class Transaction {
  private constructor(private readonly state: TransactionState) {}

  static place(input: {
    id: string;
    reference: Reference;
    quote: Quote;
    customer: TransactionCustomer;
    shipping: ShippingAddress;
    installments: number;
    now: Date;
  }): Result<Transaction, InvalidOrder> {
    const { installments } = input;
    if (
      !Number.isInteger(installments) ||
      installments < INSTALLMENTS.min ||
      installments > INSTALLMENTS.max
    ) {
      return err(
        invalidOrder(
          'installments',
          `Installments must be a whole number from ${String(INSTALLMENTS.min)} to ${String(INSTALLMENTS.max)}.`,
        ),
      );
    }
    return ok(
      new Transaction({
        id: input.id,
        reference: input.reference,
        status: 'PENDING',
        closedBy: null,
        quote: input.quote,
        customer: pickCustomer(input.customer),
        shipping: input.shipping,
        installments,
        chargeId: null,
        card: null,
        reason: null,
        stockReserved: true,
        version: 1,
        createdAt: new Date(input.now),
        updatedAt: new Date(input.now),
      }),
    );
  }

  /** Reconstruye una transacción guardada. Una referencia que no es válida es un dato corrupto: lanza. */
  static restore(snapshot: TransactionSnapshot): Transaction {
    const reference = Reference.parse(snapshot.reference);
    if (!reference.ok) {
      throw new RangeError(`Stored transaction has an invalid reference: ${snapshot.reference}`);
    }
    return new Transaction({
      id: snapshot.id,
      reference: reference.value,
      status: snapshot.status,
      closedBy: snapshot.closedBy,
      quote: Quote.restore(snapshot.quote),
      customer: pickCustomer(snapshot.customer),
      shipping: snapshot.shipping,
      installments: snapshot.installments,
      chargeId: snapshot.chargeId,
      card: snapshot.card,
      reason: snapshot.reason,
      stockReserved: snapshot.stockReserved,
      version: snapshot.version,
      createdAt: new Date(snapshot.createdAt),
      updatedAt: new Date(snapshot.updatedAt),
    });
  }

  /** Anota el cobro que aceptó la pasarela. No cambia el estado. */
  withCharge(charge: { chargeId: string; card?: CardSummary }, now: Date): Transaction {
    return new Transaction({
      ...this.state,
      chargeId: charge.chargeId,
      card:
        charge.card === undefined ? this.state.card : { brand: charge.card.brand, last4: charge.card.last4 },
      version: this.state.version + 1,
      updatedAt: new Date(now),
    });
  }

  /** Aplica lo que dijo la pasarela (o la tienda) y devuelve el cambio con los efectos que pide. */
  settle(outcome: SettleOutcome, now: Date): Result<Settlement, InvalidTransition> {
    const decision = decideSettlement(this.state, outcome);
    if (!decision.ok) return decision;
    if (decision.value.kind === 'unchanged') return ok({ kind: 'unchanged', transaction: this });

    const transaction = new Transaction({
      ...this.state,
      status: outcome.status,
      closedBy: outcome.closedBy,
      reason: outcome.reason ?? null,
      stockReserved: decision.value.stockReserved,
      version: this.state.version + 1,
      updatedAt: new Date(now),
    });
    return ok({ kind: 'changed', transaction, effects: decision.value.effects });
  }

  /**
   * Anota que el stock que pedía un APPROVED tardío no se pudo volver a apartar (la entrega queda ON_HOLD).
   * Corrige el resultado de `settle` antes de escribirlo: es la misma escritura, así que NO sube la
   * versión (`settle` ya la subió) y solo es válido sobre una transacción que todavía no se guardó.
   */
  withStockOnHold(now: Date): Transaction {
    if (!this.state.stockReserved) return this;
    return new Transaction({ ...this.state, stockReserved: false, updatedAt: new Date(now) });
  }

  toSnapshot(): TransactionSnapshot {
    return {
      id: this.state.id,
      reference: this.state.reference.value,
      status: this.state.status,
      closedBy: this.state.closedBy,
      quote: this.state.quote.toSnapshot(),
      customer: this.state.customer,
      shipping: this.state.shipping,
      installments: this.state.installments,
      chargeId: this.state.chargeId,
      card: this.state.card,
      reason: this.state.reason,
      stockReserved: this.state.stockReserved,
      version: this.state.version,
      createdAt: new Date(this.state.createdAt),
      updatedAt: new Date(this.state.updatedAt),
    };
  }

  get id(): string {
    return this.state.id;
  }

  get reference(): Reference {
    return this.state.reference;
  }

  get status(): TransactionStatus {
    return this.state.status;
  }

  get closedBy(): ClosedBy | null {
    return this.state.closedBy;
  }

  get quote(): Quote {
    return this.state.quote;
  }

  get customer(): TransactionCustomer {
    return this.state.customer;
  }

  get shipping(): ShippingAddress {
    return this.state.shipping;
  }

  get installments(): number {
    return this.state.installments;
  }

  get chargeId(): string | null {
    return this.state.chargeId;
  }

  get card(): CardSummary | null {
    return this.state.card;
  }

  get reason(): string | null {
    return this.state.reason;
  }

  get stockReserved(): boolean {
    return this.state.stockReserved;
  }

  get version(): number {
    return this.state.version;
  }

  get createdAt(): Date {
    return new Date(this.state.createdAt);
  }

  get updatedAt(): Date {
    return new Date(this.state.updatedAt);
  }
}

// Se copian solo los cuatro campos: lo que traiga de más quien llama no entra a la transacción.
function pickCustomer(customer: TransactionCustomer): TransactionCustomer {
  return {
    customerId: customer.customerId,
    fullName: customer.fullName,
    email: customer.email,
    phone: customer.phone,
  };
}

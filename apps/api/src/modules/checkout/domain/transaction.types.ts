import type { CustomerContact } from './customer-contact.value-object.js';
import type { QuoteSnapshot } from './quote.types.js';
import type { Quote } from './quote.value-object.js';
import type { Reference } from './reference.value-object.js';
import type { ShippingAddress } from './shipping-address.value-object.js';
import type { ClosedBy, TransactionStatus } from './transaction-settlement.types.js';

/** Quien compra, con el id que le asigna el caso de uso a partir del correo normalizado. */
export type TransactionCustomer = CustomerContact & { readonly customerId: string };

/** La franquicia y los últimos 4 dígitos de la tarjeta, si la pasarela los informa. */
export interface CardSummary {
  readonly brand: string;
  readonly last4: string;
}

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

export interface TransactionState {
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

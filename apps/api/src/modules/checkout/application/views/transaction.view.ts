import type { Delivery, DeliveryStatus } from '../../domain/delivery.entity.js';
import type { CardSummary, TransactionStatus } from '../../domain/transaction.entity.js';
import type { StoredTransaction } from '../ports/transaction-repository.port.js';
import { toQuoteView, type QuoteView } from './quote.view.js';

interface TransactionBaseView extends QuoteView {
  readonly id: string;
  readonly reference: string;
  readonly status: TransactionStatus;
  readonly installments: number;
  readonly card: CardSummary | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Lo que ve quien pagó o prueba conocer su correo: todo. */
export interface OwnerTransactionView extends TransactionBaseView {
  readonly customer: { readonly fullName: string; readonly email: string; readonly phone: string };
  readonly shipping: {
    readonly address: string;
    readonly addressDetail?: string;
    readonly city: string;
    readonly region: string;
  };
  /** El motivo del cierre con error, si lo hay. */
  readonly reason: string | null;
  readonly delivery: {
    readonly status: DeliveryStatus;
    readonly estimatedFrom: string;
    readonly estimatedTo: string;
  } | null;
}

/** Lo que ve quien solo tiene el enlace: correo enmascarado y de la entrega, la ciudad. */
export interface PublicTransactionView extends TransactionBaseView {
  readonly email: string;
  readonly delivery: {
    readonly status: DeliveryStatus;
    readonly city: string;
    readonly estimatedFrom: string;
    readonly estimatedTo: string;
  } | null;
}

/** `ana@example.com` pasa a `a***@example.com`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

function baseOf({ transaction }: StoredTransaction): TransactionBaseView {
  return {
    ...toQuoteView(transaction.quote),
    id: transaction.id,
    reference: transaction.reference.value,
    status: transaction.status,
    installments: transaction.installments,
    card: transaction.card,
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
  };
}

function windowOf(delivery: Delivery): { estimatedFrom: string; estimatedTo: string } {
  const { estimatedFrom, estimatedTo } = delivery.toSnapshot();
  return { estimatedFrom: estimatedFrom.toISOString(), estimatedTo: estimatedTo.toISOString() };
}

export function toOwnerTransactionView(stored: StoredTransaction): OwnerTransactionView {
  const { transaction, delivery } = stored;
  const { fullName, email, phone } = transaction.customer;
  return {
    ...baseOf(stored),
    customer: { fullName, email, phone },
    shipping: { ...transaction.shipping },
    reason: transaction.reason,
    delivery: delivery === null ? null : { status: delivery.status, ...windowOf(delivery) },
  };
}

export function toPublicTransactionView(stored: StoredTransaction): PublicTransactionView {
  const { transaction, delivery } = stored;
  return {
    ...baseOf(stored),
    email: maskEmail(transaction.customer.email),
    delivery:
      delivery === null
        ? null
        : { status: delivery.status, city: delivery.address.city, ...windowOf(delivery) },
  };
}

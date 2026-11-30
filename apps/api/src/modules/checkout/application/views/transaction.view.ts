import type { Delivery } from '../../domain/delivery.entity.js';
import type { StoredTransaction } from '../ports/transaction-repository.port.js';
import { maskEmail } from './email.format.js';
import { toQuoteView } from './quote.view.js';
import type {
  OwnerTransactionView,
  PublicTransactionView,
  TransactionBaseView,
} from './transaction.view.types.js';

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

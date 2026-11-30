import type { DeliveryStatus } from '../../domain/delivery.types.js';
import type { TransactionStatus } from '../../domain/transaction-settlement.types.js';
import type { CardSummary } from '../../domain/transaction.types.js';
import type { QuoteView } from './quote.view.types.js';

export interface TransactionBaseView extends QuoteView {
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

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';
/** Quién cerró la transacción: la pasarela con un estado final, o la tienda sin él. */
export type ClosedBy = 'gateway' | 'store';

export interface SettleOutcome {
  readonly status: Exclude<TransactionStatus, 'PENDING'>;
  readonly closedBy: ClosedBy;
  readonly reason?: string;
}

/** Lo que el caso de uso debe hacer, en la misma escritura, para que el cambio quede completo. */
export interface SettlementEffects {
  readonly createDelivery: boolean;
  readonly reReserveStock: boolean;
  readonly releaseStock: boolean;
  readonly cancelDelivery: boolean;
}

export type SettlementDecision =
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'changed';
      readonly effects: SettlementEffects;
      /** Si la transacción tiene stock apartado después del cambio. */
      readonly stockReserved: boolean;
    };

/** Lo que la política necesita saber de la transacción actual. */
export interface SettlementSubject {
  readonly status: TransactionStatus;
  readonly closedBy: ClosedBy | null;
  readonly stockReserved: boolean;
}

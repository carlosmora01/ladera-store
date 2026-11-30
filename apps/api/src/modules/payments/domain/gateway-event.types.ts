import type { CardSummary } from './charge.types.js';

export type Data = Readonly<Record<string, unknown>>;

/** Un aviso de la pasarela, con la forma ya comprobada. `data` sigue siendo de la pasarela. */
export interface GatewayEvent {
  readonly event: string;
  readonly data: Data;
  readonly environment: string;
  readonly signature: { readonly properties: readonly string[]; readonly checksum?: string };
  readonly timestamp: number;
}

/** Lo que importa de un `transaction.updated`. `status` todavía es el texto de la pasarela. */
export interface TransactionUpdate {
  readonly chargeId: string;
  readonly reference: string;
  readonly status: string;
  readonly card?: CardSummary;
  /** El motivo que da la pasarela (`status_message`), si lo da. */
  readonly statusMessage?: string;
}

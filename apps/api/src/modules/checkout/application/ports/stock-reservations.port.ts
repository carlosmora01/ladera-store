import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';

export interface StockLine {
  readonly productId: string;
  readonly quantity: number;
}

/** Los conflictos de stock del lote llevan la etiqueta `stock:<productId>` y el ítem actual, con su `stock`. */
export const STOCK_TAG_PREFIX = 'stock:';

export interface StockReservations {
  /** Resta cada cantidad si el stock alcanza; si no, el lote conflictúa. */
  stageReserve(batch: WriteBatch, lines: readonly StockLine[]): void;
  stageRelease(batch: WriteBatch, lines: readonly StockLine[]): void;
}

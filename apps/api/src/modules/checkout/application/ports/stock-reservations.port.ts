import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';

export interface StockLine {
  readonly productId: string;
  readonly quantity: number;
}

export interface StockReservations {
  /** Resta cada cantidad si el stock alcanza; si no, el lote conflictúa. */
  stageReserve(batch: WriteBatch, lines: readonly StockLine[]): void;
  stageRelease(batch: WriteBatch, lines: readonly StockLine[]): void;
}

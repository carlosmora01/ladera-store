import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';
import type { Product } from '../../domain/product.entity.js';
import type { ProductSnapshot } from '../../domain/product.types.js';
import type { StockLine } from '../../domain/stock-line.types.js';

export interface ProductRepository {
  list(): Promise<Product[]>;
  findById(id: string): Promise<Product | null>;
  /** Ignora los ids que no existen y los repetidos. */
  findByIds(ids: readonly string[]): Promise<Product[]>;
  /**
   * Resta cada cantidad si el stock alcanza. Si no alcanza (o el café no existe), el conflicto lleva la
   * etiqueta `stock:<id>` y el ítem actual; de ese ítem solo se puede confiar en `stock`.
   */
  stageReservation(batch: WriteBatch, lines: readonly StockLine[]): void;
  /** Suma cada cantidad. Un café que no existe da conflicto con la etiqueta `stock:<id>`. */
  stageRelease(batch: WriteBatch, lines: readonly StockLine[]): void;
  /** Crea los que no existen y no toca los demás. Devuelve cuántos creó. */
  seed(products: readonly ProductSnapshot[]): Promise<number>;
  /** Sobrescribe datos y stock (crea los que falten) y sube la versión. Devuelve cuántos escribió. */
  restock(products: readonly ProductSnapshot[]): Promise<number>;
}

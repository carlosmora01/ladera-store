import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';
import { ok, type Result } from '../../../../shared/domain/result.js';
import type { InvalidStockLine } from '../../domain/catalog.errors.js';
import type { StockLine } from '../../domain/stock-line.types.js';
import { validateStockLines } from '../../domain/stock-line.value-object.js';
import type { ProductRepository } from '../ports/product-repository.port.js';

/** Prepara en el lote la devolución del stock. */
export class ReleaseStock {
  constructor(private readonly products: ProductRepository) {}

  execute(batch: WriteBatch, lines: readonly StockLine[]): Result<void, InvalidStockLine> {
    const valid = validateStockLines(lines);
    if (!valid.ok) return valid;
    this.products.stageRelease(batch, valid.value);
    return ok(undefined);
  }
}

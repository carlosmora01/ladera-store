import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidStockLine, type InvalidStockLine } from './catalog.errors.js';

/** Cuántas bolsas de un café se apartan o se devuelven. */
export interface StockLine {
  readonly productId: string;
  readonly quantity: number;
}

export function isPositiveQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity > 0;
}

/** Cada línea con un café y una cantidad entera positiva, sin repetir café. */
export function validateStockLines(
  lines: readonly StockLine[],
): Result<readonly StockLine[], InvalidStockLine> {
  const seen = new Set<string>();
  for (const { productId, quantity } of lines) {
    if (productId === '' || !isPositiveQuantity(quantity) || seen.has(productId))
      return err(invalidStockLine(productId));
    seen.add(productId);
  }
  return ok(lines);
}

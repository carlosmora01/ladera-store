import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidStockLine, type InvalidStockLine } from './catalog.errors.js';
import { isPositiveQuantity } from './stock-line.rules.js';
import type { StockLine } from './stock-line.types.js';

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

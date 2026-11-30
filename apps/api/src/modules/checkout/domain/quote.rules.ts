import { err, ok, type Result } from '../../../shared/domain/result.js';
import { MAX_COFFEES_PER_ORDER } from './checkout.constants.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';
import type { OrderLine } from './order-line.value-object.js';

/** De 1 a `MAX_COFFEES_PER_ORDER` líneas y ningún café repetido. */
export function checkOrderLines(lines: readonly OrderLine[]): Result<readonly OrderLine[], InvalidOrder> {
  if (lines.length < 1 || lines.length > MAX_COFFEES_PER_ORDER) {
    return err(
      invalidOrder('items', `An order needs from 1 to ${String(MAX_COFFEES_PER_ORDER)} different coffees.`),
    );
  }
  if (new Set(lines.map((line) => line.productId)).size !== lines.length) {
    return err(invalidOrder('items', 'A coffee can appear only once in an order.'));
  }
  return ok(lines);
}

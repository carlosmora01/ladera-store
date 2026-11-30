import { err, ok, type Result } from '../../../../shared/domain/result.js';
import { amountMismatch, type AmountMismatch } from '../../domain/checkout.errors.js';
import { toQuoteView } from '../views/quote.view.js';
import type { Draft } from './place-order.types.js';

export function ensureExpectedTotal(
  draft: Draft,
  expectedTotalInCents: number,
): Result<Draft, AmountMismatch> {
  return draft.quote.total.amountInCents === expectedTotalInCents
    ? ok(draft)
    : err(amountMismatch({ ...toQuoteView(draft.quote) }));
}

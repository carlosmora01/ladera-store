import type { Money } from '../../../../shared/domain/money.value-object.js';
import type { Quote } from '../../domain/quote.value-object.js';
import type { MoneyView, QuoteView } from './quote.view.types.js';

export function toMoneyView(money: Money): MoneyView {
  return { amountInCents: money.amountInCents, currency: money.currency };
}

export function toQuoteView(quote: Quote): QuoteView {
  return {
    lines: quote.lines.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unitPrice: toMoneyView(line.unitPrice),
      lineTotal: toMoneyView(line.lineTotal),
    })),
    bags: quote.bags,
    productAmount: toMoneyView(quote.productAmount),
    vat: toMoneyView(quote.vat),
    baseFee: toMoneyView(quote.baseFee),
    deliveryFee: toMoneyView(quote.deliveryFee),
    total: toMoneyView(quote.total),
  };
}

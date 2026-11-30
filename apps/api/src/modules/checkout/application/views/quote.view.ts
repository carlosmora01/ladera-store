import type { Money } from '../../../../shared/domain/money.value-object.js';
import type { Quote } from '../../domain/quote.value-object.js';

export interface MoneyView {
  readonly amountInCents: number;
  readonly currency: 'COP';
}

export interface QuoteLineView {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPrice: MoneyView;
  readonly lineTotal: MoneyView;
}

export interface QuoteView {
  readonly lines: readonly QuoteLineView[];
  readonly bags: number;
  readonly productAmount: MoneyView;
  readonly baseFee: MoneyView;
  readonly deliveryFee: MoneyView;
  readonly total: MoneyView;
}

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
    baseFee: toMoneyView(quote.baseFee),
    deliveryFee: toMoneyView(quote.deliveryFee),
    total: toMoneyView(quote.total),
  };
}

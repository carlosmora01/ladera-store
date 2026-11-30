import type { QuoteOrder } from '../../../application/use-cases/quote-order.use-case.js';

export interface CheckoutQuoteUseCases {
  readonly quoteOrder: QuoteOrder;
}

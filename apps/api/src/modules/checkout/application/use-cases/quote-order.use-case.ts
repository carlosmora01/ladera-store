import { AsyncResult, combine } from '../../../../shared/domain/result.js';
import type { InvalidOrder, OutOfStock, ProductNotFound } from '../../domain/checkout.errors.js';
import { OrderLine } from '../../domain/order-line.value-object.js';
import { Quote, checkOrderLines } from '../../domain/quote.value-object.js';
import type { ProductCatalog } from '../ports/product-catalog.port.js';
import { toQuoteView, type QuoteView } from '../views/quote.view.js';

export interface OrderItemInput {
  readonly productId: string;
  readonly quantity: number;
}

export type QuoteOrderError = InvalidOrder | ProductNotFound | OutOfStock;

export class QuoteOrder {
  constructor(private readonly catalog: ProductCatalog) {}

  execute({ items }: { items: readonly OrderItemInput[] }): AsyncResult<QuoteView, QuoteOrderError> {
    return this.calculate(items).map(toQuoteView);
  }

  /** La cotización del dominio con los precios y el stock de ahora. */
  calculate(items: readonly OrderItemInput[]): AsyncResult<Quote, QuoteOrderError> {
    const lines = combine(items.map((item) => OrderLine.create(item)));
    return AsyncResult.from(lines)
      .andThen((valid) => checkOrderLines(valid))
      .andThen(async (valid) =>
        Quote.calculate(valid, await this.catalog.findByIds(valid.map((line) => line.productId))),
      );
  }
}

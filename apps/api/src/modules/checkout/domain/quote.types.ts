import type { Money } from '../../../shared/domain/money.value-object.js';

/** Lo que checkout necesita saber de un producto del catálogo para cotizar. */
export interface CatalogItem {
  readonly productId: string;
  readonly name: string;
  readonly priceInCents: number;
  readonly stock: number;
}

export interface QuoteLine {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPrice: Money;
  readonly lineTotal: Money;
}

export interface QuoteLineSnapshot {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPriceInCents: number;
  readonly lineTotalInCents: number;
}

export interface QuoteSnapshot {
  readonly lines: readonly QuoteLineSnapshot[];
  readonly bags: number;
  readonly productAmountInCents: number;
  readonly vatInCents: number;
  readonly baseFeeInCents: number;
  readonly deliveryFeeInCents: number;
  readonly totalInCents: number;
}

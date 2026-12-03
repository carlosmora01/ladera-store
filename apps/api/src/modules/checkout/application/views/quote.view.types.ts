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
  readonly vat: MoneyView;
  readonly baseFee: MoneyView;
  readonly deliveryFee: MoneyView;
  readonly total: MoneyView;
}

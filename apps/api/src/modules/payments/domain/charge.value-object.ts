/** Lo que la pasarela cuenta de la tarjeta de un cobro. */
export interface CardSummary {
  readonly brand: string;
  readonly last4: string;
}

/** Lo que firma la integridad de un cobro: referencia, monto en centavos y moneda, en ese orden. */
export function integrityPayload(input: {
  reference: string;
  amountInCents: number;
  currency: 'COP';
}): string {
  return `${input.reference}${String(input.amountInCents)}${input.currency}`;
}

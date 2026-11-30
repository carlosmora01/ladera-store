/** Lo que la pasarela cuenta de la tarjeta de un cobro. */
export interface CardSummary {
  readonly brand: string;
  readonly last4: string;
}

const LAST4_PATTERN = /^\d{4}$/;

/** La tarjeta, solo si la pasarela da una marca y cuatro dígitos; si no, ninguna. */
export function cardOf(brand: unknown, last4: unknown): CardSummary | undefined {
  return typeof brand === 'string' && brand !== '' && typeof last4 === 'string' && LAST4_PATTERN.test(last4)
    ? { brand, last4 }
    : undefined;
}

/** Lo que firma la integridad de un cobro: referencia, monto en centavos y moneda, en ese orden. */
export function integrityPayload(input: {
  reference: string;
  amountInCents: number;
  currency: 'COP';
}): string {
  return `${input.reference}${String(input.amountInCents)}${input.currency}`;
}

/** Lo que la pasarela cuenta de la tarjeta de un cobro. */
export interface CardSummary {
  readonly brand: string;
  readonly last4: string;
}

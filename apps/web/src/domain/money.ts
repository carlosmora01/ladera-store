/** Envío por pedido, para el texto del pie. */
export const DELIVERY_FEE_IN_CENTS = 900_000;

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

/** 13_600_000 -> "$ 136.000" */
export const formatCOP = (cents: number): string => cop.format(cents / 100);

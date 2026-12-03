// Reglas de negocio de checkout: los mismos valores del mockup. Los montos van en centavos de COP.

/** Tarifa base, una vez por pedido: 2.900 COP. */
export const BASE_FEE_IN_CENTS = 290_000;
/** Envío, una vez por pedido sin importar cuántas bolsas lleve: 9.000 COP. */
export const DELIVERY_FEE_IN_CENTS = 900_000;
/** IVA sobre los productos, en porcentaje. */
export const VAT_RATE_PERCENT = 19;
export const MAX_BAGS_PER_COFFEE = 5;
export const MAX_COFFEES_PER_ORDER = 6;
export const INSTALLMENTS = { min: 1, max: 36 } as const;
/** Entrega entre 2 y 4 días hábiles después de aprobado el pago. */
export const DELIVERY_WINDOW = { fromBusinessDays: 2, toBusinessDays: 4 } as const;

// Tiempos de la resolución del pago, en milisegundos.

/** Lo mínimo entre dos consultas a la pasarela al leer una transacción pendiente. */
export const PENDING_SYNC_INTERVAL_MS = 5_000;
/** El barrido toma las pendientes más viejas que esto. */
export const RECONCILE_AFTER_MS = 120_000;
/** El barrido no vuelve a consultar una transacción que revisó hace menos que esto. */
export const RECONCILE_RECHECK_MS = 240_000;
/** Una pendiente sin cobro registrado se busca en la pasarela por referencia pasado este tiempo. */
export const UNCHARGED_LOOKUP_AFTER_MS = RECONCILE_AFTER_MS;
/** Solo pasado este tiempo una pendiente sin cobro en la pasarela se cierra como ERROR. */
export const UNCHARGED_CLOSE_AFTER_MS = 86_400_000;
/** Cuánto vive una clave de idempotencia. */
export const IDEMPOTENCY_TTL_MS = 86_400_000;

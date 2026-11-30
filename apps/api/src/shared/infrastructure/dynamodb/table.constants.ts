export const TABLE = {
  pk: 'PK',
  sk: 'SK',
  gsi1: 'GSI1',
  gsi1pk: 'GSI1PK',
  gsi1sk: 'GSI1SK',
  ttl: 'expiresAt',
  entityType: 'entityType',
} as const;

/** Qué es cada ítem de la tabla, en su atributo `entityType`. */
export const ENTITY_TYPES = {
  product: 'Product',
  transaction: 'Transaction',
  delivery: 'Delivery',
  customer: 'Customer',
  reference: 'Reference',
  charge: 'Charge',
  idempotency: 'Idempotency',
} as const;

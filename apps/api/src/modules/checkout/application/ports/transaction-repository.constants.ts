/** Las etiquetas con que un lote que choca dice qué condición falló. */
export const TRANSACTION_WRITE_TAGS = {
  transaction: 'transaction',
  reference: 'reference',
  idempotency: 'idempotency',
  version: 'transaction-version',
} as const;

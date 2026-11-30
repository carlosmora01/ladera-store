// Límite de operaciones de TransactWriteItems.
export const MAX_WRITES = 100;
// Reintentos ante TransactionConflict y su espera aleatoria.
export const MAX_RETRIES = 3;
export const MIN_WAIT_MS = 20;
export const MAX_WAIT_MS = 120;

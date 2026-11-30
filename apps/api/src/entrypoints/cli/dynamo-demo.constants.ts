// Límite de BatchWriteItem, y cuántas veces se reintentan los borrados que DynamoDB deja sin procesar.
export const BATCH_SIZE = 25;
export const WRITE_ATTEMPTS = 5;
export const BASE_WAIT_MS = 50;

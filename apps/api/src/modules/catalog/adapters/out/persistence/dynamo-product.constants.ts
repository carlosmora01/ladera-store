import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';

// Límite de llaves de BatchGetItem, y cuántas veces se piden las que DynamoDB deja sin procesar.
export const BATCH_GET_LIMIT = 100;
export const BATCH_GET_ATTEMPTS = 5;
export const BATCH_GET_BASE_WAIT_MS = 25;

export const STOCK_NAMES = {
  '#stock': 'stock',
  '#version': 'version',
  '#entityType': TABLE.entityType,
} as const;

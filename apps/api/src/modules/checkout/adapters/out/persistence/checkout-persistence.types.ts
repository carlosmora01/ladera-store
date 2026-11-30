import type { ENTITY_TYPES } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';

/** Los ítems que solo apuntan a su transacción. */
export type LinkEntityType = typeof ENTITY_TYPES.reference | typeof ENTITY_TYPES.charge;

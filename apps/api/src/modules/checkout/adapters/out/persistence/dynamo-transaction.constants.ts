import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Condition } from '../../../../../shared/infrastructure/dynamodb/table.types.js';

export const NOT_EXISTS: Condition = { expression: 'attribute_not_exists(#pk)', names: { '#pk': TABLE.pk } };

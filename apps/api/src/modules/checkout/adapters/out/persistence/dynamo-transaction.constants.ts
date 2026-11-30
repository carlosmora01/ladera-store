import { TABLE, type Condition } from '../../../../../shared/infrastructure/dynamodb/table.js';

export const NOT_EXISTS: Condition = { expression: 'attribute_not_exists(#pk)', names: { '#pk': TABLE.pk } };

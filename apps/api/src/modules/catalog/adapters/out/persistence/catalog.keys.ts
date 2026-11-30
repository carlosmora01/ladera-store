import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Key } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import { PRODUCT_PARTITION } from './catalog.constants.js';

export function productKey(productId: string): Key {
  return { [TABLE.pk]: PRODUCT_PARTITION, [TABLE.sk]: productId };
}

/** La etiqueta del conflicto de stock de un café en la unidad de trabajo. */
export function stockTag(productId: string): string {
  return `stock:${productId}`;
}

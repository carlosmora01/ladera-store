import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import { Product } from '../../../domain/product.entity.js';
import type { ProductSnapshot } from '../../../domain/product.types.js';
import { productKey } from './catalog.keys.js';
import { dataSchema, keySchema } from './product-item.schemas.js';

export function toProductItem(snapshot: ProductSnapshot): Record<string, unknown> {
  const { id, ...data } = snapshot;
  return { ...productKey(id), [TABLE.entityType]: ENTITY_TYPES.product, ...data };
}

/** Valida el ítem leído de DynamoDB; uno que no es un producto es una falla de infraestructura. */
export function toProduct(item: unknown): Product {
  const key = keySchema.safeParse(item);
  const data = dataSchema.safeParse(item);
  if (!key.success || !data.success) {
    // Solo los nombres de los atributos, nunca sus valores.
    const issues = [...(key.error?.issues ?? []), ...(data.error?.issues ?? [])];
    const attributes = [...new Set(issues.map((issue) => issue.path.map(String).join('.')))].join(', ');
    throw new Error(`Invalid product item in DynamoDB (${attributes}).`);
  }
  return Product.restore({ id: key.data[TABLE.sk], ...data.data });
}

import { z } from 'zod';

import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import {
  COFFEE_PROCESSES,
  PRODUCT_IMAGE_PATTERN,
  Product,
  type ProductSnapshot,
} from '../../../domain/product.entity.js';
import { PRODUCT_PARTITION, productKey } from './catalog.keys.js';

const keySchema = z.object({ [TABLE.pk]: z.literal(PRODUCT_PARTITION), [TABLE.sk]: z.string().min(1) });

// Sin las llaves: un objeto de Zod descarta los atributos que no declara.
const dataSchema = z.object({
  name: z.string(),
  region: z.string(),
  origin: z.string(),
  process: z.enum(COFFEE_PROCESSES),
  altitudeMeters: z.int().nonnegative(),
  notes: z.array(z.string()),
  presentationGrams: z.int().positive(),
  lot: z.string(),
  lotSize: z.int().nonnegative(),
  stock: z.int().nonnegative(),
  priceInCents: z.int().nonnegative(),
  image: z.string().regex(PRODUCT_IMAGE_PATTERN),
  isNewLot: z.boolean(),
  description: z.string(),
  version: z.int().nonnegative(),
});

export function toProductItem(snapshot: ProductSnapshot): Record<string, unknown> {
  const { id, ...data } = snapshot;
  return { ...productKey(id), ...data };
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

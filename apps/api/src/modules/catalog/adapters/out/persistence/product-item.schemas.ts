import { z } from 'zod';

import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import { COFFEE_PROCESSES, PRODUCT_IMAGE_PATTERN } from '../../../domain/catalog.constants.js';
import { PRODUCT_PARTITION } from './catalog.constants.js';

// La llave y el tipo de ítem: lo que dice que es un producto.
export const keySchema = z.object({
  [TABLE.pk]: z.literal(PRODUCT_PARTITION),
  [TABLE.sk]: z.string().min(1),
  [TABLE.entityType]: z.literal(ENTITY_TYPES.product),
});

// Sin las llaves: un objeto de Zod descarta los atributos que no declara.
export const dataSchema = z.object({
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

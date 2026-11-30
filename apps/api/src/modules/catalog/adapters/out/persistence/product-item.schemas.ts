import { z } from 'zod';

import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import { COFFEE_PROCESSES, PRODUCT_IMAGE_PATTERN } from '../../../domain/catalog.constants.js';
import { PRODUCT_PARTITION } from './catalog.constants.js';

export const keySchema = z.object({
  [TABLE.pk]: z.literal(PRODUCT_PARTITION),
  [TABLE.sk]: z.string().min(1),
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

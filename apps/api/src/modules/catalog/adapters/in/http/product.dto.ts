import { z } from 'zod';

import { COFFEE_PROCESSES, PRODUCT_IMAGE_PATTERN } from '../../../domain/catalog.constants.js';

export const productIdSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'A product id is lowercase words joined by hyphens.');

/** La forma de `ProductView` en el cable, para el documento OpenAPI. */
export const productViewSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  region: z.string(),
  origin: z.string(),
  process: z.enum(COFFEE_PROCESSES),
  altitudeMeters: z.int(),
  notes: z.array(z.string()),
  presentationGrams: z.int(),
  lot: z.string(),
  lotSize: z.int(),
  stock: z.int().nonnegative(),
  price: z.strictObject({ amountInCents: z.int().nonnegative(), currency: z.literal('COP') }),
  image: z.string().regex(PRODUCT_IMAGE_PATTERN),
  isNewLot: z.boolean(),
  description: z.string(),
});

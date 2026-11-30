import { z } from 'zod';

import { REFERENCE_PATTERN } from '../../domain/reference';

export const moneySchema = z.object({
  amountInCents: z.number().int().nonnegative(),
  currency: z.literal('COP'),
});

const isoDateSchema = z.iso.datetime({ offset: true });
const quantitySchema = z.number().int().positive();
const countSchema = z.number().int().nonnegative();

export const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  region: z.string(),
  origin: z.string(),
  description: z.string(),
  process: z.enum(['Lavado', 'Honey', 'Natural', 'Anaeróbico']),
  altitudeMeters: countSchema,
  notes: z.array(z.string()),
  presentationGrams: quantitySchema,
  lot: z.string(),
  lotSize: countSchema,
  stock: countSchema,
  price: moneySchema,
  image: z.string().regex(/^\/products\/[a-z0-9-]+\.webp$/),
  isNewLot: z.boolean(),
});

export const productListSchema = z.array(productSchema);

const pricedLineSchema = z.object({
  productId: z.string(),
  name: z.string(),
  quantity: quantitySchema,
  unitPrice: moneySchema,
  lineTotal: moneySchema,
});

export const quoteSchema = z.object({
  lines: z.array(pricedLineSchema),
  bags: countSchema,
  productAmount: moneySchema,
  baseFee: moneySchema,
  deliveryFee: moneySchema,
  total: moneySchema,
});

export const transactionSchema = z.object({
  id: z.string(),
  reference: z.string().regex(REFERENCE_PATTERN),
  status: z.enum(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']),
  createdAt: isoDateSchema,
  lines: z.array(pricedLineSchema),
  total: moneySchema,
  installments: quantitySchema,
  card: z.object({ brand: z.string(), last4: z.string().regex(/^\d{4}$/) }).nullish(),
  customer: z.object({ email: z.string(), fullName: z.string().nullish() }),
  delivery: z
    .object({
      status: z.enum(['PREPARING', 'ON_HOLD', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
      city: z.string(),
      estimatedFrom: isoDateSchema,
      estimatedTo: isoDateSchema,
      address: z.string().nullish(),
      addressDetail: z.string().nullish(),
      region: z.string().nullish(),
    })
    .nullish(),
});

export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

export const shortagesDetailsSchema = z.object({
  shortages: z.array(z.object({ productId: z.string(), available: countSchema })),
});
export const quoteDetailsSchema = z.object({ quote: quoteSchema });
export const fieldDetailsSchema = z.object({ field: z.string() });
export const issuesDetailsSchema = z.object({
  issues: z.array(z.object({ path: z.string() })).min(1),
});

export type ProductDto = z.infer<typeof productSchema>;
export type QuoteDto = z.infer<typeof quoteSchema>;
export type TransactionDto = z.infer<typeof transactionSchema>;

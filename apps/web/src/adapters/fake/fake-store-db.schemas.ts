import { z } from 'zod';

const storedLineSchema = z.object({
  productId: z.string(),
  name: z.string(),
  quantity: z.number().int(),
  unitPriceInCents: z.number().int(),
  lineTotalInCents: z.number().int(),
});

export const storedTransactionSchema = z.object({
  id: z.string(),
  reference: z.string(),
  createdAt: z.string(),
  status: z.enum(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']),
  /** Cómo termina y cuándo (ms); se aplica en la primera lectura posterior. */
  outcome: z.enum(['APPROVED', 'DECLINED', 'ERROR']),
  settleAt: z.number(),
  lines: z.array(storedLineSchema),
  bags: z.number().int(),
  totalInCents: z.number().int(),
  installments: z.number().int(),
  customer: z.object({ email: z.string(), fullName: z.string() }),
  shipping: z.object({
    address: z.string(),
    addressDetail: z.string().nullable(),
    city: z.string(),
    region: z.string(),
  }),
});

export const fakeDbSchema = z.object({
  stock: z.record(z.string(), z.number().int()),
  prices: z.record(z.string(), z.number().int()),
  transactions: z.array(storedTransactionSchema),
  idempotency: z.record(z.string(), z.object({ fingerprint: z.string(), transactionId: z.string() })),
});

export type FakeDb = z.infer<typeof fakeDbSchema>;
export type StoredTransaction = z.infer<typeof storedTransactionSchema>;

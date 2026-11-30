import { z } from 'zod';

const cartLine = z.object({ productId: z.string(), quantity: z.number().int().positive() });

const checkoutSource = z.discriminatedUnion('type', [
  z.object({ type: z.literal('cart') }),
  z.object({ type: z.literal('direct'), productId: z.string(), quantity: z.number().int().positive() }),
]);

const maskedCard = z.object({ brand: z.enum(['VISA', 'MASTERCARD', 'UNKNOWN']), last4: z.string() });

export const deliverySchema = z.object({
  fullName: z.string(),
  email: z.string(),
  phone: z.string(),
  address: z.string(),
  addressDetail: z.string(),
  city: z.string(),
  region: z.string(),
});

const cardSummary = maskedCard.extend({
  token: z.string(),
  holder: z.string(),
  installments: z.number().int(),
  expiresAt: z.number(),
});

const acceptance = z.object({ acceptanceToken: z.string(), personalAuthToken: z.string() });

const placeOrderRequest = z.object({
  items: z.array(cartLine),
  expectedTotalInCents: z.number().int(),
  customer: z.object({ fullName: z.string(), email: z.string(), phone: z.string() }),
  shipping: z.object({
    address: z.string(),
    addressDetail: z.string().optional(),
    city: z.string(),
    region: z.string(),
  }),
  payment: z.object({
    cardToken: z.string(),
    installments: z.number().int(),
    acceptanceToken: z.string(),
    personalAuthToken: z.string(),
  }),
});

const attempt = z.object({
  key: z.string(),
  fingerprint: z.string(),
  request: placeOrderRequest,
  source: checkoutSource,
  card: maskedCard,
  createdAt: z.number(),
  inFlight: z.boolean(),
});

const currentPayment = z.object({
  transactionId: z.string(),
  reference: z.string(),
  email: z.string(),
  startedAt: z.number(),
  source: checkoutSource,
  items: z.array(cartLine),
  card: maskedCard,
});

const settledPayment = currentPayment.extend({
  status: z.enum(['APPROVED', 'DECLINED', 'ERROR', 'VOIDED']),
  settledAt: z.number(),
  toastPending: z.boolean(),
});

const lastPurchase = z.object({
  transactionId: z.string(),
  reference: z.string(),
  email: z.string(),
  items: z.array(cartLine),
  source: checkoutSource,
});

export const progressSchema = z.object({
  savedAt: z.number(),
  cart: z.object({ lines: z.array(cartLine) }),
  checkout: z.object({
    source: checkoutSource,
    delivery: deliverySchema.nullable(),
    rememberDelivery: z.boolean(),
    card: cardSummary.nullable(),
    acceptance: acceptance.nullable(),
    attempt: attempt.nullable(),
  }),
  payment: z.object({
    current: currentPayment.nullable(),
    lastSettled: settledPayment.nullable(),
    lastPurchase: lastPurchase.nullable(),
  }),
  order: z.object({ query: z.object({ reference: z.string(), email: z.string() }).nullable() }),
});

export type Progress = z.infer<typeof progressSchema>;

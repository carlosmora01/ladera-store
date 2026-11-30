import type { ChargeRequest } from '../../../src/modules/payments/application/use-cases/charge-card.types.js';

/** Secretos evidentemente falsos: nunca llaves reales ni ejemplos de la documentación de la pasarela. */
export const TEST_SECRETS = {
  privateKey: 'private-key-for-tests',
  integritySecret: 'integrity-secret-for-tests',
  eventsSecret: 'events-secret-for-tests',
} as const;

/** Una llave pública evidentemente falsa. */
export const TEST_PUBLIC_KEY = 'public-key-for-tests';

/** Una transacción tal como la responde la pasarela. */
export const GATEWAY_TRANSACTION = {
  id: 'charge-123',
  created_at: '2026-12-01T15:00:00.000Z',
  amount_in_cents: 32_790_000,
  reference: 'LAD-7K2Q9DXM4P',
  currency: 'COP',
  payment_method_type: 'CARD',
  payment_method: { type: 'CARD', installments: 3, extra: { brand: 'VISA', last_four: '4242' } },
  status: 'PENDING',
  status_message: null,
};

export const CHARGE_REQUEST: ChargeRequest = {
  reference: 'LAD-7K2Q9DXM4P',
  amountInCents: 32_790_000,
  customer: { email: 'ana@example.test', fullName: 'Ana María Restrepo', phone: '3001234567' },
  cardToken: 'tok_card_for_tests',
  installments: 3,
  acceptanceToken: 'acceptance-token-for-tests',
  personalAuthToken: 'personal-auth-token-for-tests',
};

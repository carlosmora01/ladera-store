import type { CurrentPayment } from '../../src/store/app.actions';
import type { CardSummary } from '../../src/domain/checkout';
import type { Transaction } from '../../src/domain/transaction';

export function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: '0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e',
    reference: 'LAD-7K2Q9DXM4P',
    status: 'PENDING',
    createdAt: '2026-11-27T15:00:00.000Z',
    lines: [
      {
        productId: 'pink-bourbon-huila',
        name: 'Pink Bourbon',
        quantity: 2,
        unitPriceInCents: 6_800_000,
        lineTotalInCents: 13_600_000,
      },
    ],
    bags: 2,
    totalInCents: 14_790_000,
    installments: 3,
    card: null,
    customer: { email: 'a***@example.com', fullName: null },
    delivery: null,
    ...overrides,
  };
}

export function makeCurrentPayment(overrides: Partial<CurrentPayment> = {}): CurrentPayment {
  return {
    transactionId: '0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e',
    reference: 'LAD-7K2Q9DXM4P',
    email: 'ana@example.com',
    startedAt: 1_000,
    source: { type: 'cart' },
    items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
    card: { brand: 'VISA', last4: '4242' },
    ...overrides,
  };
}

export function makeCardSummary(overrides: Partial<CardSummary> = {}): CardSummary {
  return {
    token: 'tok_fake_abcd1234_4242',
    brand: 'VISA',
    last4: '4242',
    holder: 'ANA GÓMEZ',
    installments: 3,
    expiresAt: 10_000_000,
    ...overrides,
  };
}

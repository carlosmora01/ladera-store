import type { Transaction, TransactionDelivery } from '../../src/domain/transaction';

export function makeDelivery(overrides: Partial<TransactionDelivery> = {}): TransactionDelivery {
  return {
    status: 'PREPARING',
    city: 'Medellín',
    estimatedFrom: '2026-12-02T15:00:00.000Z',
    estimatedTo: '2026-12-04T15:00:00.000Z',
    address: 'Carrera 43A # 7-50',
    addressDetail: 'Torre 2, 302',
    region: 'Antioquia',
    ...overrides,
  };
}

export function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'txn-test-0001',
    reference: 'LAD-7K2Q9DXM4P',
    status: 'APPROVED',
    createdAt: '2026-11-28T16:42:00.000Z',
    lines: [
      {
        productId: 'geisha-narino',
        name: 'Geisha',
        quantity: 2,
        unitPriceInCents: 9_600_000,
        lineTotalInCents: 19_200_000,
      },
      {
        productId: 'pink-bourbon-huila',
        name: 'Pink Bourbon',
        quantity: 1,
        unitPriceInCents: 6_800_000,
        lineTotalInCents: 6_800_000,
      },
    ],
    bags: 3,
    totalInCents: 27_190_000,
    installments: 1,
    card: { brand: 'VISA', last4: '4242' },
    customer: { email: 'ana@example.com', fullName: 'Ana Gómez' },
    delivery: makeDelivery(),
    ...overrides,
  };
}

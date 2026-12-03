import { createHttpStoreApi } from '../../src/adapters/http/http-store-api.adapter';
import type { PlaceOrderRequest } from '../../src/domain/checkout';
import { scriptedFetch, type ScriptedResponse } from './scripted-fetch';

export const BASE = '/api/v1';

export const money = (amountInCents: number) => ({ amountInCents, currency: 'COP' });

export const productView = {
  id: 'pink-bourbon-huila',
  name: 'Pink Bourbon',
  region: 'Huila',
  origin: 'Finca El Mirador, Pitalito, Huila',
  process: 'Lavado',
  altitudeMeters: 1750,
  notes: ['Frambuesa', 'Panela', 'Jazmín'],
  presentationGrams: 340,
  lot: '07',
  lotSize: 60,
  stock: 24,
  price: money(6_800_000),
  image: '/products/pink-bourbon-huila.webp',
  isNewLot: false,
  description: 'Un lote pequeño.',
};

export const quoteView = {
  lines: [
    {
      productId: 'pink-bourbon-huila',
      name: 'Pink Bourbon',
      quantity: 2,
      unitPrice: money(6_800_000),
      lineTotal: money(13_600_000),
    },
    {
      productId: 'geisha-narino',
      name: 'Geisha',
      quantity: 1,
      unitPrice: money(9_600_000),
      lineTotal: money(9_600_000),
    },
  ],
  bags: 3,
  productAmount: money(23_200_000),
  vat: money(4_408_000),
  baseFee: money(290_000),
  deliveryFee: money(900_000),
  total: money(28_798_000),
};

// Lo que comparten las dos vistas de la transacción, como las manda el API.
const transactionBase = {
  id: '0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e',
  reference: 'LAD-7K2Q9DXM4P',
  status: 'APPROVED',
  installments: 3,
  card: { brand: 'VISA', last4: '4242' },
  createdAt: '2026-11-27T15:00:00.000Z',
  updatedAt: '2026-11-27T15:00:05.000Z',
  lines: [
    {
      productId: 'pink-bourbon-huila',
      name: 'Pink Bourbon',
      quantity: 2,
      unitPrice: money(6_800_000),
      lineTotal: money(13_600_000),
    },
    {
      productId: 'sidra-antioquia',
      name: 'Sidra',
      quantity: 1,
      unitPrice: money(8_400_000),
      lineTotal: money(8_400_000),
    },
  ],
  bags: 3,
  productAmount: money(22_000_000),
  vat: money(4_180_000),
  baseFee: money(290_000),
  deliveryFee: money(900_000),
  total: money(27_370_000),
};

const window = { estimatedFrom: '2026-12-01T15:00:00.000Z', estimatedTo: '2026-12-03T15:00:00.000Z' };

export const ownerTransactionView = {
  ...transactionBase,
  customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
  shipping: { address: 'Calle 10 # 5-20', addressDetail: 'Apto 301', city: 'Medellín', region: 'Antioquia' },
  reason: null,
  delivery: { status: 'PREPARING', ...window },
};

export const publicTransactionView = {
  ...transactionBase,
  email: 'a***@example.com',
  delivery: { status: 'PREPARING', city: 'Medellín', ...window },
};

export const placeRequest: PlaceOrderRequest = {
  items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
  expectedTotalInCents: 17_374_000,
  customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
  shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
  payment: {
    cardToken: 'tok_fake_abcd1234_4242',
    installments: 3,
    acceptanceToken: 'fake-end-user-policy',
    personalAuthToken: 'fake-personal-data-auth',
  },
};

export const errorBody = (code: string, details?: unknown, requestId = 'req-1') => ({
  error: { code, message: 'No mostrar este texto.', details, requestId },
});

export function setup(responses: readonly ScriptedResponse[], baseUrl = BASE) {
  const fetchFn = scriptedFetch(responses);
  const api = createHttpStoreApi({ baseUrl, fetch: fetchFn });
  return { api, fetchFn };
}

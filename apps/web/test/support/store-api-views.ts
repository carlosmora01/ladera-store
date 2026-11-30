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
  palette: { color: '#f0b23a', colorDeep: '#c98a17' },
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
  baseFee: money(290_000),
  deliveryFee: money(900_000),
  total: money(24_390_000),
};

export const ownerTransactionView = {
  id: '0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e',
  reference: 'LAD-7K2Q9DXM4P',
  status: 'APPROVED',
  createdAt: '2026-11-27T15:00:00.000Z',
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
  total: money(23_190_000),
  installments: 3,
  card: { brand: 'VISA', last4: '4242' },
  customer: { email: 'ana@correo.com', fullName: 'Ana Gómez' },
  delivery: {
    status: 'PREPARING',
    city: 'Medellín',
    estimatedFrom: '2026-12-01T15:00:00.000Z',
    estimatedTo: '2026-12-03T15:00:00.000Z',
    address: 'Calle 10 # 5-20',
    addressDetail: 'Apto 301',
    region: 'Antioquia',
  },
};

export const publicTransactionView = {
  ...ownerTransactionView,
  customer: { email: 'a***@correo.com' },
  delivery: {
    status: 'PREPARING',
    city: 'Medellín',
    estimatedFrom: '2026-12-01T15:00:00.000Z',
    estimatedTo: '2026-12-03T15:00:00.000Z',
  },
};

export const placeRequest: PlaceOrderRequest = {
  items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
  expectedTotalInCents: 14_790_000,
  customer: { fullName: 'Ana Gómez', email: 'ana@correo.com', phone: '3112345678' },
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

export async function failureOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof Error) return error;
    throw new TypeError('The promise rejected with something that is not an Error');
  }
  throw new Error('The promise was expected to reject');
}

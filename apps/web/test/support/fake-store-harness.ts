import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import type { CartLine } from '../../src/domain/cart';
import {
  buildPlaceOrderRequest,
  type Acceptance,
  type CardSummary,
  type PlaceOrderRequest,
} from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';

export const PINK = 'pink-bourbon-huila';
export const GEISHA = 'geisha-narino';
export const SIDRA = 'sidra-antioquia';
export const CATURRA = 'caturra-natural-cauca';

export const APPROVED_TOKEN = 'tok_fake_abcd1234_4242';
export const DECLINED_TOKEN = 'tok_fake_abcd1234_1111';
export const SLOW_TOKEN = 'tok_fake_abcd1234_0002';
export const OTHER_TOKEN = 'tok_fake_abcd1234_4444';

// Viernes 27 de noviembre de 2026, 10:00 en Bogotá.
export const START = Date.parse('2026-11-27T15:00:00Z');
export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const delivery: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'Ana@Example.com',
  phone: '311 234 5678',
  address: 'Calle 10 # 5-20',
  addressDetail: 'Apto 301',
  city: 'Medellín',
  region: 'Antioquia',
};

const acceptance: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function setup(options: Parameters<typeof createFakeStoreApi>[0] = {}) {
  const storage = memoryStorage();
  const clock = { now: START };
  const api = createFakeStoreApi({
    storage,
    latencyMs: 0,
    processingMs: 2_600,
    slowProcessingMs: 45_000,
    now: () => clock.now,
    random: seeded(7),
    ...options,
  });
  return { api, storage, clock };
}

export type Api = ReturnType<typeof setup>['api'];

export async function requestFor(
  api: Api,
  items: CartLine[],
  token = APPROVED_TOKEN,
): Promise<PlaceOrderRequest> {
  const quote = await api.quoteOrder(items);
  const card: CardSummary = {
    token,
    brand: 'VISA',
    last4: token.slice(-4),
    holder: 'ANA GOMEZ',
    installments: 3,
    expiresAt: START + 1_800_000,
  };
  return buildPlaceOrderRequest({ lines: items, quote, delivery, card, acceptance });
}

export const pinkOnly: CartLine[] = [{ productId: PINK, quantity: 2 }];

export const stockOf = async (api: Api, productId: string): Promise<number | undefined> =>
  (await api.listProducts()).find((product) => product.id === productId)?.stock;

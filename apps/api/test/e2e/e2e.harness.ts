import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';

import { AppModule } from '../../src/app.module.js';
import { buildContainer, type Container } from '../../src/composition/container.js';
import { loadAppConfig } from '../../src/shared/infrastructure/config/load-app-config.js';
import { createNestApp } from '../../src/shared/infrastructure/nest/create-nest-app.js';
import { FixedClock } from '../support/fixed.clock.js';
import { MemoryLogger } from '../support/memory.logger.js';
import { ScriptedPaymentGateway } from '../support/scripted-payment-gateway.js';

export const GEISHA = 'geisha-narino';
export const PINK_BOURBON = 'pink-bourbon-huila';
export const START = new Date('2026-12-01T15:00:00.000Z');
/** 2 Geisha: 2 × 96.000 más tarifa base y envío. */
export const GEISHA_ORDER_TOTAL = 2 * 9_600_000 + 290_000 + 900_000;
const PENDING_CARD_SECONDS = 45;

export interface Api {
  readonly app: NestFastifyApplication;
  readonly container: Container;
  readonly gateway: ScriptedPaymentGateway;
  readonly clock: FixedClock;
  readonly logger: MemoryLogger;
}

/**
 * La app completa en memoria (el catálogo real, el reloj fijo y una pasarela programada que responde por la
 * última cifra de la tarjeta, como la de pruebas): `4242` aprueba, `1111` rechaza, `0002` tarda 45 s y
 * cualquier otra termina en error.
 */
export async function startApi(
  options: { originVerifySecret?: string; env?: Record<string, string | undefined> } = {},
): Promise<Api> {
  const clock = new FixedClock(START);
  const logger = new MemoryLogger();
  const gateway = new ScriptedPaymentGateway();
  actLikeTheTestGateway(gateway, clock);
  const container = await buildContainer(loadAppConfig(options.env ?? {}), {
    logger,
    clock,
    paymentGateway: gateway,
  });
  const app = await createNestApp({
    modules: [AppModule.register(container)],
    swagger: false,
    logger,
    ...(options.originVerifySecret === undefined ? {} : { originVerifySecret: options.originVerifySecret }),
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, container, gateway, clock, logger };
}

function actLikeTheTestGateway(gateway: ScriptedPaymentGateway, clock: FixedClock): void {
  const charges = new Map<string, { suffix: string; at: number }>();
  gateway.onCharge = (request) => {
    const chargeId = `ch-${String(charges.size + 1)}`;
    const suffix = request.cardToken.slice(-4);
    charges.set(chargeId, { suffix, at: clock.now().getTime() });
    const card = { brand: 'VISA', last4: suffix };
    if (suffix === '4242') return { kind: 'accepted', chargeId, status: 'APPROVED', card };
    if (suffix === '1111') return { kind: 'accepted', chargeId, status: 'DECLINED', card };
    if (suffix === '0002') return { kind: 'accepted', chargeId, status: 'PENDING', card };
    return { kind: 'accepted', chargeId, status: 'ERROR', card };
  };
  gateway.onFetch = (chargeId) => {
    const charge = charges.get(chargeId);
    if (charge === undefined) return { kind: 'unknown' };
    const waited = clock.now().getTime() - charge.at >= PENDING_CARD_SECONDS * 1_000;
    const card = { brand: 'VISA', last4: charge.suffix };
    return { kind: 'found', chargeId, status: waited ? 'APPROVED' : 'PENDING', card };
  };
}

export interface OrderBody {
  items: { productId: string; quantity: number }[];
  expectedTotalInCents: number;
  customer: { fullName: string; email: string; phone: string };
  shipping: { address: string; addressDetail?: string; city: string; region: string };
  payment: { cardToken: string; installments: number; acceptanceToken: string; personalAuthToken: string };
}

export function anOrderBody(overrides: Partial<OrderBody> = {}, card = '4242'): OrderBody {
  return {
    items: [{ productId: GEISHA, quantity: 2 }],
    expectedTotalInCents: GEISHA_ORDER_TOTAL,
    customer: { fullName: 'Ana María Torres', email: 'Ana@Correo.com', phone: '3001234567' },
    shipping: {
      address: 'Carrera 7 # 71-21',
      addressDetail: 'Torre B, apto 502',
      city: 'Bogotá',
      region: 'Bogotá D. C.',
    },
    payment: {
      cardToken: `tok_test_${card}`,
      installments: 3,
      acceptanceToken: 'acceptance-token',
      personalAuthToken: 'personal-auth-token',
    },
    ...overrides,
  };
}

export function pay(
  api: Api,
  body: unknown,
  headers: Record<string, string> = { 'idempotency-key': randomUUID() },
): Promise<LightMyRequestResponse> {
  return api.app.inject({ method: 'POST', url: '/api/v1/transactions', headers, payload: body as object });
}

export function post(api: Api, url: string, body: unknown): Promise<LightMyRequestResponse> {
  return api.app.inject({ method: 'POST', url, payload: body as object });
}

export function get(api: Api, url: string): Promise<LightMyRequestResponse> {
  return api.app.inject({ method: 'GET', url });
}

export const stockOfGeisha = async (api: Api): Promise<number | undefined> => {
  const found = await api.container.catalog.getProduct.execute({ productId: GEISHA });
  return found.ok ? found.value.stock : undefined;
};

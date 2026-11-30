import { createHash, randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';

import { AppModule } from '../../src/app.module.js';
import { buildContainer, type Container } from '../../src/composition/container.js';
import { FAKE_GATEWAY_SECRETS } from '../../src/shared/infrastructure/config/app-config.schema.js';
import { loadAppConfig } from '../../src/shared/infrastructure/config/load-app-config.js';
import { createNestApp } from '../../src/shared/infrastructure/nest/create-nest-app.js';
import { FixedClock } from '../support/fixed.clock.js';
import { MemoryLogger } from '../support/memory.logger.js';

export const GEISHA = 'geisha-narino';
export const PINK_BOURBON = 'pink-bourbon-huila';
export const START = new Date('2026-12-01T15:00:00.000Z');
/** 2 Geisha: 2 × 96.000 más tarifa base y envío. */
export const GEISHA_ORDER_TOTAL = 2 * 9_600_000 + 290_000 + 900_000;

export interface Api {
  readonly app: NestFastifyApplication;
  readonly container: Container;
  readonly clock: FixedClock;
  readonly logger: MemoryLogger;
  /** Cuántas veces se cobró a la pasarela. */
  charges(): number;
}

/**
 * La app completa en memoria: el catálogo real, el reloj fijo y la pasarela falsa, que decide por los
 * últimos cuatro dígitos del token: `4242` aprueba, `1111` rechaza, `0002` tarda 45 s y cualquier otro
 * termina en error.
 */
export async function startApi(
  options: { originVerifySecret?: string; env?: Record<string, string | undefined> } = {},
): Promise<Api> {
  const clock = new FixedClock(START);
  const logger = new MemoryLogger();
  const container = await buildContainer(loadAppConfig(options.env ?? {}), { logger, clock });
  const charged = jest.spyOn(container.payments.chargeCard, 'execute');
  const app = await createNestApp({
    modules: [AppModule.register(container)],
    swagger: false,
    logger,
    ...(options.originVerifySecret === undefined ? {} : { originVerifySecret: options.originVerifySecret }),
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, container, clock, logger, charges: () => charged.mock.calls.length };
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
      cardToken: `tok_fake_test_${card}`,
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

export interface SignedEventOptions {
  readonly chargeId: string;
  readonly reference: string;
  readonly status: string;
  readonly event?: string;
  readonly environment?: string;
  readonly secret?: string;
  readonly timestamp?: number;
  /** Sin checksum en el cuerpo: va en la cabecera. */
  readonly withoutChecksum?: boolean;
}

/** Un aviso de la pasarela firmado con el secreto de eventos de pruebas. */
export function signedEvent(options: SignedEventOptions): Record<string, unknown> {
  const { chargeId, reference, status, withoutChecksum = false } = options;
  const timestamp = options.timestamp ?? 1_700_000_000;
  const secret = options.secret ?? FAKE_GATEWAY_SECRETS.eventsSecret;
  return {
    event: options.event ?? 'transaction.updated',
    data: {
      transaction: {
        id: chargeId,
        reference,
        status,
        payment_method: { extra: { brand: 'VISA', last_four: '4242' } },
      },
    },
    environment: options.environment ?? 'test',
    signature: {
      properties: ['transaction.id', 'transaction.status'],
      ...(withoutChecksum ? {} : { checksum: checksumOf(chargeId, status, timestamp, secret) }),
    },
    timestamp,
  };
}

export function checksumOf(chargeId: string, status: string, timestamp: number, secret: string): string {
  return createHash('sha256')
    .update(`${chargeId}${status}${String(timestamp)}${secret}`)
    .digest('hex');
}

export function sendEvent(
  api: Api,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  return api.app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/payment-gateway',
    headers,
    payload: body as object,
  });
}

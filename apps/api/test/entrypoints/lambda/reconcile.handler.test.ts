import { readFileSync } from 'node:fs';

import { describe, expect, it } from '@jest/globals';

import { buildContainer } from '../../../src/composition/container.js';
import type { Container } from '../../../src/composition/container.types.js';
import { createReconcileHandler } from '../../../src/entrypoints/lambda/reconcile.handler.js';
import { loadAppConfig } from '../../../src/shared/infrastructure/config/load-app-config.js';
import { anOrder } from '../../modules/checkout/application/checkout.harness.js';
import { FixedClock } from '../../support/fixed.clock.js';
import { MemoryLogger } from '../../support/memory.logger.js';

const SCHEDULER_EVENT: unknown = JSON.parse(
  readFileSync(new URL('../../support/events/scheduler.reconcile.json', import.meta.url), 'utf8'),
);
const NOW_MS = 1_764_601_200_000;
const THREE_MINUTES_MS = 3 * 60 * 1_000;

// Tarifa base más envío, una vez por pedido.
const FEES_IN_CENTS = 290_000 + 900_000;

// Un pedido de una bolsa con la tarjeta lenta de la pasarela falsa: queda PENDING con su cobro registrado.
async function placeSlowOrder(
  container: Container,
  product: { id: string; priceInCents: number } = { id: 'geisha-narino', priceInCents: 9_600_000 },
): Promise<void> {
  const order = anOrder({
    items: [{ productId: product.id, quantity: 1 }],
    expectedTotalInCents:
      product.priceInCents + Math.round((product.priceInCents * 19) / 100) + FEES_IN_CENTS,
    payment: { ...anOrder().payment, cardToken: 'tok_fake_slow_0002' },
  });
  const placed = await container.checkout.placeOrder.execute(order);
  if (!placed.ok || placed.value.transaction.status !== 'PENDING')
    throw new Error('the order did not stay pending');
}

async function setUp() {
  const clock = new FixedClock();
  const container = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger(), clock });
  const lines: string[] = [];
  const handler = createReconcileHandler({
    container: () => Promise.resolve(container),
    write: (line) => lines.push(line),
    now: () => NOW_MS,
  });
  return { clock, container, lines, handler };
}

const emf = (counts: { checked: number; settled: number; alerts: number }) => ({
  _aws: {
    Timestamp: NOW_MS,
    CloudWatchMetrics: [
      {
        Namespace: 'LaderaStore',
        Dimensions: [['Stage']],
        Metrics: [
          { Name: 'PendingChecked', Unit: 'Count' },
          { Name: 'PendingSettled', Unit: 'Count' },
          { Name: 'PendingAlerts', Unit: 'Count' },
        ],
      },
    ],
  },
  Stage: 'local',
  PendingChecked: counts.checked,
  PendingSettled: counts.settled,
  PendingAlerts: counts.alerts,
});

describe('reconcile handler', () => {
  it('settles a pending transaction older than the sweep age', async () => {
    const { clock, container, handler } = await setUp();
    await placeSlowOrder(container);
    clock.advance(THREE_MINUTES_MS);

    expect(await handler(SCHEDULER_EVENT)).toEqual({ checked: 1, settled: 1, closed: 0, alerts: 0 });
  });

  it('writes the EMF metric line with the three counts', async () => {
    const { clock, container, lines, handler } = await setUp();
    await placeSlowOrder(container);
    clock.advance(THREE_MINUTES_MS);

    await handler(SCHEDULER_EVENT);

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toEqual(emf({ checked: 1, settled: 1, alerts: 0 }));
  });

  it('writes the metric line with zeros when nothing is pending, and tolerates an empty or undefined event', async () => {
    const { lines, handler } = await setUp();

    expect(await handler(undefined)).toEqual({ checked: 0, settled: 0, closed: 0, alerts: 0 });
    expect(await handler({})).toEqual({ checked: 0, settled: 0, closed: 0, alerts: 0 });

    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      emf({ checked: 0, settled: 0, alerts: 0 }),
      emf({ checked: 0, settled: 0, alerts: 0 }),
    ]);
  });

  it('at most 10 per round', async () => {
    const { clock, container, handler } = await setUp();
    for (let order = 0; order < 11; order += 1)
      await placeSlowOrder(container, { id: 'castillo-honey-tolima', priceInCents: 5_200_000 });
    clock.advance(THREE_MINUTES_MS);

    const first = await handler(undefined);

    expect(first.checked).toBe(10);
    expect(first.settled).toBe(10);
  });

  it('builds the application once for every round', async () => {
    let boots = 0;
    const container = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });
    const handler = createReconcileHandler({
      container: () => {
        boots += 1;
        return Promise.resolve(container);
      },
      write: () => undefined,
    });

    await handler(undefined);
    await handler(undefined);

    expect(boots).toBe(1);
  });
});

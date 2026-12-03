import { randomUUID } from 'node:crypto';

import { describe, expect, it } from '@jest/globals';

import { IDEMPOTENCY_TTL_MS } from '../../../../../src/modules/checkout/domain/checkout.constants.js';
import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { GEISHA, GEISHA_ORDER_TOTAL, PINK_BOURBON, anOrder, setUpCheckout } from '../checkout.harness.js';

// El mismo objeto con las claves en el orden contrario.
const reversed = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).reverse()) as T;

describe('PlaceOrder idempotency', () => {
  it('replays the same transaction for the same key and body', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();

    const first = unwrap(await harness.placeOrder.execute(order));
    const second = unwrap(await harness.placeOrder.execute(order));

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.transaction).toEqual(first.transaction);
    expect(harness.gateway.charges).toHaveLength(1);
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('does not care about the order of the keys of the body', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    const shuffled = {
      ...order,
      payment: reversed(order.payment),
      shipping: reversed(order.shipping),
      customer: reversed(order.customer),
    };

    await harness.placeOrder.execute(order);
    const replay = unwrap(await harness.placeOrder.execute(shuffled));

    expect(replay.replayed).toBe(true);
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('answers IDEMPOTENCY_KEY_REUSED for the same key and another body', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    await harness.placeOrder.execute(order);

    const other = anOrder({
      idempotencyKey: order.idempotencyKey,
      items: [{ productId: PINK_BOURBON, quantity: 1 }],
      expectedTotalInCents: 6_800_000 + 1_292_000 + 1_190_000,
    });
    const error = unwrapErr(await harness.placeOrder.execute(other));

    expect(error).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', kind: 'unprocessable' });
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('checks the key before looking at the products, so a reused key never reaches the catalog', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    await harness.placeOrder.execute(order);

    const error = unwrapErr(
      await harness.placeOrder.execute(
        anOrder({
          idempotencyKey: order.idempotencyKey,
          items: [{ productId: 'unknown-coffee', quantity: 1 }],
        }),
      ),
    );

    expect(error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('replays even when the first request reserved the last bags', async () => {
    const harness = await setUpCheckout({ stock: { [GEISHA]: 2 } });
    const order = anOrder();
    await harness.placeOrder.execute(order);
    expect(await harness.stockOf(GEISHA)).toBe(0);

    const replay = unwrap(await harness.placeOrder.execute(order));

    expect(replay.replayed).toBe(true);
    expect(replay.transaction.id).toBe('tx-1');
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('treats a key older than 24 hours as new', async () => {
    const harness = await setUpCheckout({ stock: { [GEISHA]: 5 } });
    const order = anOrder();
    const first = unwrap(await harness.placeOrder.execute(order));
    harness.clock.advance(IDEMPOTENCY_TTL_MS + 1_000);

    const second = unwrap(await harness.placeOrder.execute(order));

    expect(second.replayed).toBe(false);
    expect(second.transaction.id).not.toBe(first.transaction.id);
    expect(harness.gateway.charges).toHaveLength(2);
  });

  it('replays the current state of the transaction', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    await harness.placeOrder.execute(order);
    unwrap(await harness.settleTransaction.execute({ reference: 'LAD-0000000001', status: 'DECLINED' }));

    const replay = unwrap(await harness.placeOrder.execute(order));

    expect(replay).toMatchObject({ replayed: true, transaction: { status: 'DECLINED' } });
  });

  it('the same request twice at once places one transaction and charges once', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();

    const [first, second] = await Promise.all([
      harness.placeOrder.execute(order),
      harness.placeOrder.execute(order),
    ]);

    expect([unwrap(first).replayed, unwrap(second).replayed].sort()).toEqual([false, true]);
    expect(unwrap(first).transaction.id).toBe(unwrap(second).transaction.id);
    expect(harness.gateway.charges).toHaveLength(1);
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect(harness.transactionStore.size).toBe(4);
  });

  it('two requests at once with the same key and another body: one is placed, the other is IDEMPOTENCY_KEY_REUSED', async () => {
    const harness = await setUpCheckout();
    const key = randomUUID();
    const first = anOrder({ idempotencyKey: key });
    const second = anOrder({
      idempotencyKey: key,
      items: [{ productId: GEISHA, quantity: 1 }],
      expectedTotalInCents: GEISHA_ORDER_TOTAL - 9_600_000 - 1_824_000,
    });

    const results = await Promise.all([
      harness.placeOrder.execute(first),
      harness.placeOrder.execute(second),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const loser = results.find((result) => !result.ok);
    expect(loser && unwrapErr(loser).code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(harness.gateway.charges).toHaveLength(1);
  });
});

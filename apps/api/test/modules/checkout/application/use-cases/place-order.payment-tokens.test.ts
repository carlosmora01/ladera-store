import { describe, expect, it } from '@jest/globals';

import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { anOrder, setUpCheckout } from '../checkout.harness.js';

describe('PlaceOrder idempotency with single-use payment tokens', () => {
  it('replays the same key and body even when the card and acceptance tokens are fresh', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    const first = unwrap(await harness.placeOrder.execute(order));

    const retry = {
      ...order,
      payment: {
        ...order.payment,
        cardToken: 'tok_test_fresh_after_retry_4242',
        acceptanceToken: 'fresh-acceptance-token',
        personalAuthToken: 'fresh-personal-auth-token',
      },
    };
    const second = unwrap(await harness.placeOrder.execute(retry));

    expect(second).toMatchObject({ replayed: true, transaction: { id: first.transaction.id } });
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('still answers IDEMPOTENCY_KEY_REUSED when the installments change', async () => {
    const harness = await setUpCheckout();
    const order = anOrder();
    await harness.placeOrder.execute(order);

    const other = { ...order, payment: { ...order.payment, installments: order.payment.installments + 1 } };

    expect(unwrapErr(await harness.placeOrder.execute(other))).toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });
});

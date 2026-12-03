import { createHash } from 'node:crypto';

import { describe, expect, it } from '@jest/globals';

import {
  customerKey,
  flatKey,
} from '../../../../../src/modules/checkout/adapters/out/persistence/checkout.keys.js';
import { PAYMENT_NOT_ACCEPTED } from '../../../../../src/modules/checkout/application/use-cases/place-order.constants.js';
import { SequentialReferenceGenerator } from '../../../../support/sequential-references.js';
import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import {
  CARD_TOKEN,
  GEISHA,
  GEISHA_ORDER_TOTAL,
  START,
  anOrder,
  setUpCheckout,
} from '../checkout.harness.js';

const VISA = { brand: 'VISA', last4: '4242' } as const;
const ONE_GEISHA = {
  items: [{ productId: GEISHA, quantity: 1 }],
  expectedTotalInCents: 9_600_000 + 1_824_000 + 1_190_000,
};

describe('PlaceOrder', () => {
  it('creates a PENDING transaction, reserves stock and charges once', async () => {
    const harness = await setUpCheckout();

    const { transaction, replayed } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(replayed).toBe(false);
    expect(transaction).toMatchObject({
      id: 'tx-1',
      reference: 'LAD-0000000001',
      status: 'PENDING',
      installments: 3,
      bags: 2,
      total: { amountInCents: GEISHA_ORDER_TOTAL, currency: 'COP' },
      customer: { fullName: 'Ana María Torres', email: 'ana@example.com', phone: '3001234567' },
      card: null,
      reason: null,
      delivery: null,
    });
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect(harness.gateway.charges).toEqual([
      {
        reference: 'LAD-0000000001',
        amountInCents: GEISHA_ORDER_TOTAL,
        customer: { email: 'ana@example.com', fullName: 'Ana María Torres', phone: '3001234567' },
        cardToken: CARD_TOKEN,
        installments: 3,
        acceptanceToken: 'acceptance-token',
        personalAuthToken: 'personal-auth-token',
      },
    ]);
    expect((await harness.transactions.findById('tx-1'))?.transaction.chargeId).toBe('ch-0');
  });

  it('writes the customer under its normalized email with a deterministic id', async () => {
    const harness = await setUpCheckout();

    await harness.placeOrder.execute(anOrder());

    const digest = createHash('sha256').update('ana@example.com').digest('hex').slice(0, 20);
    const expectedId = `CUS-${digest}`;
    expect(harness.customerStore.get(flatKey(customerKey('ana@example.com')))).toMatchObject({
      customerId: expectedId,
      fullName: 'Ana María Torres',
      firstPurchaseAt: START.toISOString(),
    });
    expect((await harness.transactions.findById('tx-1'))?.transaction.customer.customerId).toBe(expectedId);
  });

  it('answers AMOUNT_MISMATCH with the new quote and charges nothing', async () => {
    const harness = await setUpCheckout();

    const error = unwrapErr(await harness.placeOrder.execute(anOrder({ expectedTotalInCents: 1_000 })));

    expect(error).toMatchObject({
      code: 'AMOUNT_MISMATCH',
      kind: 'conflict',
      details: { quote: { total: { amountInCents: GEISHA_ORDER_TOTAL, currency: 'COP' }, bags: 2 } },
    });
    expect(harness.gateway.charges).toHaveLength(0);
    expect(await harness.stockOf(GEISHA)).toBe(3);
    expect(harness.transactionStore.size).toBe(0);
  });

  it('answers OUT_OF_STOCK when the reservation fails at commit', async () => {
    // El catálogo que ve la cotización todavía cree que hay stock.
    const harness = await setUpCheckout({
      decorateCatalog: (catalog) => ({
        findByIds: async (ids) => (await catalog.findByIds(ids)).map((item) => ({ ...item, stock: 99 })),
      }),
    });

    const error = unwrapErr(
      await harness.placeOrder.execute(
        anOrder({
          items: [{ productId: GEISHA, quantity: 5 }],
          expectedTotalInCents: 5 * 9_600_000 + 9_120_000 + 1_190_000,
        }),
      ),
    );

    expect(error).toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { shortages: [{ productId: GEISHA, available: 3 }] },
    });
    expect(harness.gateway.charges).toHaveLength(0);
    expect(await harness.stockOf(GEISHA)).toBe(3);
    expect(harness.transactionStore.size).toBe(0);
    expect(harness.customerStore.size).toBe(0);
  });

  it('two orders for the last bag: one succeeds, one gets OUT_OF_STOCK', async () => {
    const harness = await setUpCheckout({ stock: { [GEISHA]: 1 } });

    const results = await Promise.all([
      harness.placeOrder.execute(anOrder(ONE_GEISHA)),
      harness.placeOrder.execute(anOrder(ONE_GEISHA)),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const loser = results.find((result) => !result.ok);
    expect(loser && unwrapErr(loser)).toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { shortages: [{ productId: GEISHA, available: 0 }] },
    });
    expect(await harness.stockOf(GEISHA)).toBe(0);
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('a rejected charge ends in ERROR and gives the stock back', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'rejected', reason: 'The card token expired' });

    const { transaction } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(transaction).toMatchObject({ status: 'ERROR', reason: PAYMENT_NOT_ACCEPTED, delivery: null });
    expect(await harness.stockOf(GEISHA)).toBe(3);
    expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status: 'ERROR' }]);
  });

  it('an unknown charge result stays PENDING with the stock reserved', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'unknown' });

    const { transaction } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(transaction.status).toBe('PENDING');
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect((await harness.transactions.findById('tx-1'))?.transaction.chargeId).toBeNull();
  });

  it('an immediately approved charge creates the delivery', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-9', status: 'APPROVED', card: VISA });

    const { transaction } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(transaction).toMatchObject({
      status: 'APPROVED',
      card: VISA,
      // Martes a las 10:00 en Colombia: de 2 a 4 días hábiles después.
      delivery: {
        status: 'PREPARING',
        estimatedFrom: '2026-12-03T15:00:00.000Z',
        estimatedTo: '2026-12-07T15:00:00.000Z',
      },
    });
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect((await harness.transactions.findById('tx-1'))?.transaction.chargeId).toBe('ch-9');
    expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status: 'APPROVED' }]);
  });

  it('an accepted charge that is still pending only records the charge and the card', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-5', status: 'PENDING', card: VISA });

    const { transaction } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(transaction).toMatchObject({ status: 'PENDING', card: VISA });
    expect((await harness.transactions.findByChargeId('ch-5'))?.transaction.id).toBe('tx-1');
    expect(harness.notifier.events).toEqual([]);
  });

  it('never stores the card token', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-9', status: 'APPROVED', card: VISA });

    await harness.placeOrder.execute(anOrder());

    const stored = JSON.stringify([...harness.transactionStore.values(), ...harness.customerStore.values()]);
    const logged = JSON.stringify(harness.logger.entries);
    for (const secret of [CARD_TOKEN, 'acceptance-token', 'personal-auth-token']) {
      expect(stored).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    expect(harness.transactionStore.size).toBeGreaterThan(0);
  });

  it('answers INVALID_ORDER for a bad contact, address or installments, before touching anything', async () => {
    const harness = await setUpCheckout();
    const base = anOrder();
    const invalid = [
      anOrder({ customer: { ...base.customer, fullName: 'Ana' } }),
      anOrder({ customer: { ...base.customer, phone: '2001234567' } }),
      anOrder({ shipping: { ...base.shipping, region: 'Narnia' } }),
      anOrder({ payment: { ...base.payment, installments: 37 } }),
      anOrder({ items: [] }),
    ];

    for (const order of invalid) {
      expect(unwrapErr(await harness.placeOrder.execute(order))).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
      });
    }
    expect(harness.gateway.charges).toHaveLength(0);
    expect(await harness.stockOf(GEISHA)).toBe(3);
    expect(harness.transactionStore.size).toBe(0);
  });

  it('answers PRODUCT_NOT_FOUND for a coffee that does not exist', async () => {
    const harness = await setUpCheckout();

    const error = unwrapErr(
      await harness.placeOrder.execute(anOrder({ items: [{ productId: 'unknown-coffee', quantity: 1 }] })),
    );

    expect(error).toMatchObject({ code: 'PRODUCT_NOT_FOUND', details: { productId: 'unknown-coffee' } });
  });

  it('generates another reference and retries once when the reference is already taken', async () => {
    const taken = 'LAD-AAAAAAAAAA';
    const harness = await setUpCheckout({
      references: new SequentialReferenceGenerator([taken, taken, 'LAD-BBBBBBBBBB']),
    });
    harness.gateway.onCharge = () => ({ kind: 'unknown' });

    const first = unwrap(await harness.placeOrder.execute(anOrder(ONE_GEISHA)));
    const second = unwrap(await harness.placeOrder.execute(anOrder(ONE_GEISHA)));

    expect(first.transaction.reference).toBe(taken);
    expect(second.transaction.reference).toBe('LAD-BBBBBBBBBB');
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('throws when two generated references in a row are taken: that is infrastructure', async () => {
    const taken = 'LAD-AAAAAAAAAA';
    const harness = await setUpCheckout({
      references: new SequentialReferenceGenerator([taken, taken, taken]),
    });
    await harness.placeOrder.execute(anOrder(ONE_GEISHA));

    await expect(
      harness.placeOrder.execute(anOrder(ONE_GEISHA)).match(
        () => 'ok',
        () => 'err',
      ),
    ).rejects.toThrow('references in a row');
    expect(await harness.stockOf(GEISHA)).toBe(2);
  });

  it('throws when the reference generator produces something that is not a reference', async () => {
    const harness = await setUpCheckout({
      references: new SequentialReferenceGenerator(['not-a-reference']),
    });

    await expect(
      harness.placeOrder.execute(anOrder()).match(
        () => 'ok',
        () => 'err',
      ),
    ).rejects.toThrow('invalid reference');
  });
});

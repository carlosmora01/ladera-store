import { describe, expect, it } from '@jest/globals';

import { FAKE_CATALOG } from '../../../src/adapters/fake/fake-catalog.seed';
import { FAKE_DB_KEY } from '../../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../../src/adapters/storage/memory.storage';
import { ConnectionError, StoreApiError } from '../../../src/ports/port.errors';
import {
  APPROVED_TOKEN,
  DECLINED_TOKEN,
  GEISHA,
  OTHER_TOKEN,
  PINK,
  SIDRA,
  SLOW_TOKEN,
  pinkOnly,
  requestFor,
  setup,
  stockOf,
} from '../../support/fake-store-harness';

describe('how a payment settles', () => {
  it('4242 settles APPROVED with a delivery 2 to 4 business days later', async () => {
    const { api, clock } = setup();
    const { transaction } = await api.placeOrder(await requestFor(api, pinkOnly, APPROVED_TOKEN), 'key-1');

    clock.now += 2_599;
    expect((await api.getTransaction(transaction.id)).status).toBe('PENDING');
    clock.now += 1;
    const settled = await api.getTransaction(transaction.id);

    expect(settled.status).toBe('APPROVED');
    expect(settled.delivery).toEqual({
      status: 'PREPARING',
      city: 'Medellín',
      estimatedFrom: '2026-12-01T15:00:02.600Z',
      estimatedTo: '2026-12-03T15:00:02.600Z',
      address: null,
      addressDetail: null,
      region: null,
    });
    expect(await stockOf(api, PINK)).toBe(22);
  });

  it('the Mastercard 0297 settles APPROVED and 0354 settles ERROR', async () => {
    const { api, clock } = setup();
    const approved = await api.placeOrder(await requestFor(api, pinkOnly, 'tok_fake_abcd1234_0297'), 'key-1');
    const failed = await api.placeOrder(await requestFor(api, pinkOnly, 'tok_fake_abcd1234_0354'), 'key-2');

    clock.now += 2_600;

    expect((await api.getTransaction(approved.transaction.id)).status).toBe('APPROVED');
    expect((await api.getTransaction(failed.transaction.id)).status).toBe('ERROR');
  });

  it('1111 settles DECLINED and gives the stock back', async () => {
    const { api, clock } = setup();
    const { transaction } = await api.placeOrder(await requestFor(api, pinkOnly, DECLINED_TOKEN), 'key-1');
    expect(await stockOf(api, PINK)).toBe(22);

    clock.now += 2_600;

    expect((await api.getTransaction(transaction.id)).status).toBe('DECLINED');
    expect((await api.getTransaction(transaction.id)).delivery).toBeNull();
    expect(await stockOf(api, PINK)).toBe(24);
  });

  it('any other card settles ERROR', async () => {
    const { api, clock } = setup();
    const other = await api.placeOrder(await requestFor(api, pinkOnly, OTHER_TOKEN), 'key-1');
    const garbage = await api.placeOrder(
      await requestFor(api, [{ productId: SIDRA, quantity: 1 }], 'not-a-token'),
      'key-2',
    );

    clock.now += 2_600;

    expect((await api.getTransaction(other.transaction.id)).status).toBe('ERROR');
    expect((await api.getTransaction(garbage.transaction.id)).status).toBe('ERROR');
    expect(await stockOf(api, PINK)).toBe(24);
    expect(await stockOf(api, SIDRA)).toBe(12);
  });

  it('0002 stays PENDING until slowProcessingMs', async () => {
    const { api, clock } = setup();
    const { transaction } = await api.placeOrder(await requestFor(api, pinkOnly, SLOW_TOKEN), 'key-1');

    clock.now += 2_600;
    expect((await api.getTransaction(transaction.id)).status).toBe('PENDING');
    clock.now += 42_399;
    expect((await api.getTransaction(transaction.id)).status).toBe('PENDING');
    clock.now += 1;
    expect((await api.getTransaction(transaction.id)).status).toBe('APPROVED');
  });

  it('settles on the first read, once, and keeps the answer', async () => {
    const { api, clock, storage } = setup({ processingMs: 0 });
    await api.placeOrder(await requestFor(api, pinkOnly, DECLINED_TOKEN), 'key-1');

    expect(api.transactions()[0]?.status).toBe('DECLINED');
    expect(api.transactions()[0]?.status).toBe('DECLINED');
    expect(await stockOf(api, PINK)).toBe(24);
    clock.now += 1_000_000;
    expect(await stockOf(api, PINK)).toBe(24);
    expect(storage.dump()[FAKE_DB_KEY]).toContain('"status":"DECLINED"');
  });
});

describe('reading a transaction', () => {
  it('getTransaction masks the email and hides the address', async () => {
    const { api } = setup({ processingMs: 0 });
    const { transaction } = await api.placeOrder(await requestFor(api, pinkOnly), 'key-1');

    const view = await api.getTransaction(transaction.id);

    expect(view.customer).toEqual({ email: 'a***@example.com', fullName: null });
    expect(view.delivery).toMatchObject({
      city: 'Medellín',
      address: null,
      addressDetail: null,
      region: null,
    });
    expect(JSON.stringify(view)).not.toContain('Calle 10');
    await expect(api.getTransaction('missing-id')).rejects.toMatchObject({
      code: 'TRANSACTION_NOT_FOUND',
      status: 404,
    });
  });

  it('lookUpTransaction matches lad-… and the email in any case, and a wrong email is TRANSACTION_NOT_FOUND', async () => {
    const { api } = setup({ processingMs: 0 });
    const { transaction } = await api.placeOrder(await requestFor(api, pinkOnly), 'key-1');

    const view = await api.lookUpTransaction({
      reference: ` ${transaction.reference.toLowerCase()} `,
      email: ' ANA@EXAMPLE.COM ',
    });

    expect(view.id).toBe(transaction.id);
    expect(view.customer).toEqual({ email: 'ana@example.com', fullName: 'Ana Gómez' });
    expect(view.delivery).toMatchObject({
      address: 'Calle 10 # 5-20',
      addressDetail: 'Apto 301',
      region: 'Antioquia',
    });

    await expect(
      api.lookUpTransaction({ reference: transaction.reference, email: 'otra@example.com' }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
    await expect(
      api.lookUpTransaction({ reference: 'LAD-0000000000', email: 'ana@example.com' }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
  });

  it('gives every transaction its own id and reference', async () => {
    const { api } = setup();
    const first = await api.placeOrder(await requestFor(api, pinkOnly), 'key-1');
    const second = await api.placeOrder(await requestFor(api, pinkOnly), 'key-2');

    expect(second.transaction.id).not.toBe(first.transaction.id);
    expect(second.transaction.reference).not.toBe(first.transaction.reference);
  });
});

describe('a signal that is already aborted', () => {
  it('makes the call fail as a network error', async () => {
    const { api } = setup();
    const controller = new AbortController();
    controller.abort();
    const { signal } = controller;

    await expect(api.listProducts(signal)).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.quoteOrder(pinkOnly, signal)).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.getTransaction('tx-1', signal)).rejects.toBeInstanceOf(ConnectionError);
    await expect(
      api.lookUpTransaction({ reference: 'LAD-0000000000', email: 'a@example.com' }, signal),
    ).rejects.toBeInstanceOf(ConnectionError);
  });
});

describe('failNext', () => {
  it("failNext('placeOrderAfterCommit') creates the transaction and throws; the retry with the same key replays it", async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);
    api.failNext('placeOrderAfterCommit');

    await expect(api.placeOrder(request, 'key-1')).rejects.toBeInstanceOf(ConnectionError);
    expect(api.transactions()).toHaveLength(1);
    expect(await stockOf(api, PINK)).toBe(22);

    const retry = await api.placeOrder(request, 'key-1');
    expect(retry.replayed).toBe(true);
    expect(retry.transaction.id).toBe(api.transactions()[0]?.id);
  });

  it("failNext('placeOrderBeforeCommit') throws without creating anything", async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);
    api.failNext('placeOrderBeforeCommit');

    await expect(api.placeOrder(request, 'key-1')).rejects.toMatchObject({ reason: 'network' });
    expect(api.transactions()).toEqual([]);
    expect((await api.placeOrder(request, 'key-1')).replayed).toBe(false);
  });

  it('fails as many times as asked, for each operation', async () => {
    const { api } = setup();
    api.failNext('listProducts', 2);
    api.failNext('quoteOrder');
    api.failNext('getTransaction');
    api.failNext('lookUpTransaction');

    await expect(api.listProducts()).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.listProducts()).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.listProducts()).resolves.toHaveLength(6);
    await expect(api.quoteOrder(pinkOnly)).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.quoteOrder(pinkOnly)).resolves.toBeDefined();
    await expect(api.getTransaction('x')).rejects.toBeInstanceOf(ConnectionError);
    await expect(api.getTransaction('x')).rejects.toBeInstanceOf(StoreApiError);
    await expect(
      api.lookUpTransaction({ reference: 'LAD-0000000000', email: 'a@example.com' }),
    ).rejects.toBeInstanceOf(ConnectionError);
  });
});

describe('storage', () => {
  it('persists in storage across instances', async () => {
    const storage = memoryStorage();
    const first = setup({ storage }).api;
    const request = await requestFor(first, pinkOnly);
    const placed = await first.placeOrder(request, 'key-1');
    first.setPrice(GEISHA, 9_700_000);

    const second = setup({ storage }).api;

    expect(await stockOf(second, PINK)).toBe(22);
    expect((await second.listProducts()).find((product) => product.id === GEISHA)?.priceInCents).toBe(
      9_700_000,
    );
    expect(second.transactions().map((transaction) => transaction.id)).toEqual([placed.transaction.id]);
    expect((await second.placeOrder(request, 'key-1')).replayed).toBe(true);
  });

  it('reset restores the seed', async () => {
    const { api, storage } = setup();
    await api.placeOrder(await requestFor(api, pinkOnly), 'key-1');
    api.setStock(GEISHA, 0);
    api.setPrice(SIDRA, 1);

    api.reset();

    expect(await api.listProducts()).toEqual(FAKE_CATALOG);
    expect(api.transactions()).toEqual([]);
    expect(storage.dump()[FAKE_DB_KEY]).toBeUndefined();
  });

  it('starts from the seed when what is stored is corrupt', async () => {
    for (const stored of ['{not json', '{"stock":1}', '[]']) {
      const { api } = setup({ storage: memoryStorage({ [FAKE_DB_KEY]: stored }) });
      expect(await api.listProducts()).toEqual(FAKE_CATALOG);
    }
  });
});

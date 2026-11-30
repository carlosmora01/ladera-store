import { describe, expect, it } from '@jest/globals';

import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import type { KeyValueStorage } from '../../src/ports/key-value-storage.port';
import { api } from '../../src/store/api';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeStore } from '../../src/store/make-store';
import {
  DELIVERY_KEY,
  loadProgress,
  PROGRESS_KEY,
  PROGRESS_TTL_MS,
  saveProgress,
} from '../../src/store/persistence';
import { CARD_DATA, findCardData, parsedStorage } from '../support/action-recorder';
import { ACCEPTANCE, DELIVERY, PINK, usableCard } from '../support/checkout-flow';
import { asRecord, attemptStart, fillEverything } from '../support/persistence-flow';
import { makeStubPorts } from '../support/stub-ports';
import { makeTestStore, TEST_NOW } from '../support/test-store';
import { makeCurrentPayment } from '../support/transaction-fixtures';

describe('saving and loading the progress', () => {
  it('round-trips cart, checkout, payment and order', async () => {
    const { store, storage } = await fillEverything();
    const state = store.getState();
    expect(state.payment.lastSettled).not.toBeNull();
    expect(state.payment.lastPurchase).not.toBeNull();
    expect(state.payment.current).not.toBeNull();
    expect(state.checkout.attempt).not.toBeNull();

    expect(loadProgress(storage, TEST_NOW)).toEqual({
      cart: { lines: state.cart.lines, notice: null },
      checkout: { ...state.checkout, restored: true },
      payment: { ...state.payment, paying: false },
      order: state.order,
    });
  });

  it('saves only what belongs to the progress and never card data', async () => {
    const { storage } = await fillEverything();

    const saved = parsedStorage(storage.dump())[PROGRESS_KEY];

    expect(saved).toMatchObject({ savedAt: TEST_NOW });
    expect(Object.keys(asRecord(saved)).sort()).toEqual(['cart', 'checkout', 'order', 'payment', 'savedAt']);
    expect(Object.keys(asRecord(asRecord(saved).checkout)).sort()).toEqual([
      'acceptance',
      'attempt',
      'card',
      'delivery',
      'rememberDelivery',
      'source',
    ]);
    expect(findCardData(saved, CARD_DATA)).toEqual([]);
    expect(storage.dump()[PROGRESS_KEY]).not.toContain('"notice"');
    expect(storage.dump()[PROGRESS_KEY]).not.toContain('"paying"');
    expect(storage.dump()[PROGRESS_KEY]).not.toContain('"restored"');
  });

  it('saves after the actions that change those parts and not after the others', async () => {
    const inner = memoryStorage();
    const writes: string[] = [];
    const storage: KeyValueStorage = {
      get: (key) => inner.get(key),
      set: (key, value) => {
        writes.push(key);
        inner.set(key, value);
      },
      remove: (key) => {
        inner.remove(key);
      },
    };
    const store = makeStore({ ports: makeStubPorts().ports, storage, now: () => TEST_NOW });

    await store.dispatch(api.endpoints.getLegalTerms.initiate());
    expect(writes).toEqual([]);

    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    expect(writes).toEqual([PROGRESS_KEY]);
  });

  it('corrupt JSON or another shape starts clean and removes the key', async () => {
    const { storage: good } = await fillEverything();
    const valid = asRecord(JSON.parse(good.dump()[PROGRESS_KEY] ?? 'null'));
    const wrongShapes = [
      '{not json',
      '',
      '[]',
      'null',
      '{"savedAt":1}',
      JSON.stringify({ ...valid, savedAt: 'yesterday' }),
      JSON.stringify({ ...valid, cart: { lines: [{ productId: PINK, quantity: 'two' }] } }),
    ];

    for (const raw of wrongShapes) {
      const storage = memoryStorage({ [PROGRESS_KEY]: raw });

      expect(loadProgress(storage, TEST_NOW)).toBeUndefined();
      expect(storage.get(PROGRESS_KEY)).toBeNull();
    }
  });

  it('returns nothing when nothing was saved', () => {
    expect(loadProgress(memoryStorage(), TEST_NOW)).toBeUndefined();
  });

  it('after 24 h keeps only the cart', async () => {
    const { store, storage } = await fillEverything();
    const lines = store.getState().cart.lines;

    expect(loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS - 1)).toMatchObject({
      checkout: { delivery: DELIVERY },
      payment: { current: { transactionId: makeCurrentPayment().transactionId } },
    });
    expect(loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS)).toEqual({ cart: { lines, notice: null } });
    expect(PROGRESS_TTL_MS).toBe(86_400_000);
  });

  it('an expired card is dropped with its acceptance', async () => {
    const { store, storage } = await fillEverything();
    const { expiresAt } = usableCard();

    const fresh = loadProgress(storage, expiresAt - 1);
    const expired = loadProgress(storage, expiresAt);

    expect(fresh?.checkout?.card).toEqual(usableCard());
    expect(expired?.checkout).toMatchObject({
      card: null,
      acceptance: null,
      delivery: DELIVERY,
      attempt: store.getState().checkout.attempt,
      restored: true,
    });
  });

  it('marks restored for a half-done checkout', () => {
    const withDetails = makeTestStore();
    withDetails.store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );
    expect(loadProgress(withDetails.storage, TEST_NOW)?.checkout?.restored).toBe(true);

    const onlyAttempt = makeTestStore();
    attemptStart(onlyAttempt.store);
    expect(loadProgress(onlyAttempt.storage, TEST_NOW)?.checkout?.restored).toBe(true);

    const onlyCart = makeTestStore();
    onlyCart.store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    expect(loadProgress(onlyCart.storage, TEST_NOW)?.checkout?.restored).toBe(false);
  });

  it('keeps the settled payments and the last purchase', async () => {
    const { storage } = await fillEverything();

    const loaded = loadProgress(storage, TEST_NOW);

    expect(loaded?.payment?.lastSettled).toMatchObject({ transactionId: 'old-payment', status: 'APPROVED' });
    expect(loaded?.payment?.lastPurchase).toMatchObject({ transactionId: 'old-payment' });
  });
});

describe('what stays in the storage after 24 h', () => {
  it('rewrites the stored progress with only the cart as soon as it is read', async () => {
    const { store, storage } = await fillEverything();
    const lines = store.getState().cart.lines;
    const before = storage.dump()[PROGRESS_KEY] ?? '';
    expect(before).toContain('ana@example.com');

    loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS);

    const after = storage.dump()[PROGRESS_KEY] ?? '';
    expect(parsedStorage(storage.dump())[PROGRESS_KEY]).toMatchObject({
      cart: { lines },
      checkout: { delivery: null, card: null, acceptance: null, attempt: null },
      payment: { current: null, lastSettled: null, lastPurchase: null },
      order: { query: null },
    });
    for (const gone of [
      'ana@example.com',
      '3112345678',
      'Calle 10',
      usableCard().token,
      'key-1',
      'LAD-7K2Q9DXM4P',
    ]) {
      expect(after).not.toContain(gone);
    }
  });

  it('keeps the remembered delivery, which the person asked for, when it rewrites the progress', async () => {
    const { storage } = await fillEverything({ remember: true });

    loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS);

    expect(parsedStorage(storage.dump())[DELIVERY_KEY]).toEqual(DELIVERY);
  });

  it('an attempt expires 24 h after it was created, however often the progress is saved', async () => {
    const { store, storage } = await fillEverything();
    const state = store.getState();
    const later = TEST_NOW + PROGRESS_TTL_MS - 1_000;
    saveProgress(storage, state, later);

    const fresh = loadProgress(storage, later);
    const stale = loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS + 1_000);

    expect(fresh?.checkout?.attempt).toMatchObject({ key: 'key-1', createdAt: TEST_NOW });
    expect(loadProgress(storage, later + 2_000)?.checkout?.attempt).toBeNull();
    expect(stale?.checkout?.attempt).toBeNull();
  });
});

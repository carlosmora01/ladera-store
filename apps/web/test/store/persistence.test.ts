import { describe, expect, it } from '@jest/globals';

import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import type { KeyValueStorage } from '../../src/ports/key-value-storage.port';
import { api } from '../../src/store/api';
import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeStore } from '../../src/store/make-store';
import { orderActions } from '../../src/store/order.slice';
import { DELIVERY_KEY, loadProgress, PROGRESS_KEY, PROGRESS_TTL_MS } from '../../src/store/persistence';
import { CARD_DATA, findCardData, parsedStorage } from '../support/action-recorder';
import { ACCEPTANCE, DELIVERY, PINK, prepareCheckout, usableCard } from '../support/checkout-flow';
import { makeStubPorts } from '../support/stub-ports';
import { makeTestStore, TEST_NOW, type TestStore } from '../support/test-store';
import { makeCardSummary, makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('An object was expected');
  return Object.fromEntries(Object.entries(value));
}

const attemptStart = (store: TestStore) => {
  const lines = [{ productId: PINK, quantity: 2 }];
  const request = {
    items: lines,
    expectedTotalInCents: 14_790_000,
    customer: { fullName: DELIVERY.fullName, email: DELIVERY.email, phone: DELIVERY.phone },
    shipping: { address: DELIVERY.address, city: DELIVERY.city, region: DELIVERY.region },
    payment: {
      cardToken: usableCard().token,
      installments: 3,
      acceptanceToken: ACCEPTANCE.acceptanceToken,
      personalAuthToken: ACCEPTANCE.personalAuthToken,
    },
  };
  store.dispatch(
    checkoutActions.attemptStarted({
      key: 'key-1',
      fingerprint: 'abc',
      request,
      source: { type: 'cart' },
      card: { brand: 'VISA', last4: '4242' },
    }),
  );
};

/** Un store con algo en cada parte que se guarda. */
async function fillEverything(options: { remember?: boolean } = {}) {
  const made = makeTestStore();
  const { store } = made;
  await prepareCheckout(store, { remember: options.remember ?? false });
  const settled = makeCurrentPayment({ transactionId: 'old-payment', reference: 'LAD-0000000001' });
  store.dispatch(paymentStarted(settled));
  store.dispatch(
    paymentSettled({
      transaction: makeTransaction({ id: 'old-payment', status: 'APPROVED' }),
      settledAt: TEST_NOW - 1_000,
      source: settled.source,
      items: settled.items,
    }),
  );
  store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
  store.dispatch(
    checkoutActions.detailsSubmitted({
      delivery: DELIVERY,
      card: usableCard(),
      acceptance: ACCEPTANCE,
      remember: options.remember ?? false,
    }),
  );
  attemptStart(store);
  store.dispatch(paymentStarted(makeCurrentPayment({ startedAt: TEST_NOW })));
  store.dispatch(orderActions.queryChanged({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@correo.com' }));
  return made;
}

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

describe('the remembered delivery', () => {
  it('uses the remembered delivery when the progress has none', async () => {
    const { storage } = await fillEverything({ remember: true });
    expect(parsedStorage(storage.dump())[DELIVERY_KEY]).toEqual(DELIVERY);
    storage.remove(PROGRESS_KEY);

    const loaded = loadProgress(storage, TEST_NOW);

    expect(loaded).toEqual({
      checkout: {
        source: { type: 'cart' },
        delivery: DELIVERY,
        rememberDelivery: true,
        card: null,
        acceptance: null,
        restored: false,
        attempt: null,
      },
    });
  });

  it('puts the remembered delivery in an expired progress and keeps the cart', async () => {
    const { store, storage } = await fillEverything({ remember: true });

    const loaded = loadProgress(storage, TEST_NOW + PROGRESS_TTL_MS);

    expect(loaded).toMatchObject({
      cart: { lines: store.getState().cart.lines },
      checkout: { delivery: DELIVERY, rememberDelivery: true, card: null, attempt: null, restored: false },
    });
    expect(loaded?.payment).toBeUndefined();
  });

  it('keeps the delivery of the progress when it has one', async () => {
    const { storage } = await fillEverything({ remember: false });
    storage.set(DELIVERY_KEY, JSON.stringify({ ...DELIVERY, fullName: 'Otra Persona' }));

    expect(loadProgress(storage, TEST_NOW)?.checkout?.delivery).toEqual(DELIVERY);
  });

  it('writes it only when the person asked to remember it', () => {
    const { store, storage } = makeTestStore();
    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );
    expect(storage.get(DELIVERY_KEY)).toBeNull();

    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: true,
      }),
    );
    expect(parsedStorage(storage.dump())[DELIVERY_KEY]).toEqual(DELIVERY);

    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );
    expect(storage.get(DELIVERY_KEY)).toBeNull();
  });

  it('deliveryForgotten removes it', async () => {
    const { store, storage } = await fillEverything({ remember: true });
    expect(storage.get(DELIVERY_KEY)).not.toBeNull();

    store.dispatch(checkoutActions.deliveryForgotten());

    expect(storage.get(DELIVERY_KEY)).toBeNull();
    expect(loadProgress(storage, TEST_NOW)?.checkout?.delivery).toBeNull();
  });

  it('a corrupt remembered delivery is removed and ignored', () => {
    for (const raw of ['{not json', '{"fullName":1}', '[]']) {
      const storage = memoryStorage({ [DELIVERY_KEY]: raw });

      expect(loadProgress(storage, TEST_NOW)).toBeUndefined();
      expect(storage.get(DELIVERY_KEY)).toBeNull();
    }
  });
});

describe('a storage that fails', () => {
  const failing: KeyValueStorage = {
    get: () => {
      throw new Error('denied');
    },
    set: () => {
      throw new Error('full');
    },
    remove: () => {
      throw new Error('denied');
    },
  };

  it('a storage that throws does not break the store', () => {
    expect(loadProgress(failing, TEST_NOW)).toBeUndefined();

    const store = makeStore({ ports: makeStubPorts().ports, storage: failing, now: () => TEST_NOW });
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: makeCardSummary({ expiresAt: TEST_NOW + 1 }),
        acceptance: ACCEPTANCE,
        remember: true,
      }),
    );
    store.dispatch(checkoutActions.deliveryForgotten());

    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(store.getState().checkout.delivery).toBeNull();
  });
});

import { describe, expect, it } from '@jest/globals';

import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import type { KeyValueStorage } from '../../src/ports/key-value-storage.port';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeStore } from '../../src/store/make-store';
import { DELIVERY_KEY, loadProgress, PROGRESS_KEY, PROGRESS_TTL_MS } from '../../src/store/persistence';
import { parsedStorage } from '../support/action-recorder';
import { ACCEPTANCE, DELIVERY, PINK } from '../support/checkout-flow';
import { fillEverything } from '../support/persistence-flow';
import { makeStubPorts } from '../support/stub-ports';
import { makeTestStore, TEST_NOW } from '../support/test-store';
import { makeCardSummary } from '../support/transaction-fixtures';
import { usableCard } from '../support/checkout-flow';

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

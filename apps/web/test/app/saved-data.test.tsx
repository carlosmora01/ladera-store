import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { screen, waitFor } from '@testing-library/react';

import { createFakeStoreApi, FAKE_DB_KEY } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { DELIVERY_KEY, PROGRESS_KEY } from '../../src/store/persistence';
import { ACCEPTANCE, DELIVERY, PINK } from '../support/checkout-flow';
import { parsedStorage } from '../support/action-recorder';
import { makeCardSummary } from '../support/transaction-fixtures';
import { seedPendingPayment } from '../support/progress-seeds';
import { renderApp } from '../support/render-app';

const DAY_MS = 86_400_000;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('what the browser saved', () => {
  it('24 h later the delivery, card and payment are gone but the cart stays', async () => {
    const storage = memoryStorage();
    const saved = Date.now() - DAY_MS - 60_000;
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 2_000 });
    await seedPendingPayment(storeApi, storage, saved, [
      cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }),
      checkoutActions.started({ type: 'cart' }),
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: makeCardSummary({ expiresAt: saved + 1_800_000 }),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    ]);

    const { user, store } = renderApp({ storage, storeApi });

    expect(await screen.findByRole('button', { name: 'Abrir el carrito, 2 bolsas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mi pedido/ })).not.toHaveAttribute('title');
    const { cart, checkout, payment } = store.getState();
    expect(cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(checkout).toMatchObject({ delivery: null, card: null, acceptance: null, attempt: null });
    expect(payment.current).toBeNull();
    const progress = parsedStorage(storage.dump())[PROGRESS_KEY];
    expect(progress).toMatchObject({
      cart: { lines: [{ productId: PINK, quantity: 2 }] },
      checkout: { delivery: null, card: null },
      payment: { current: null },
    });

    await user.click(screen.getByRole('button', { name: 'Abrir el carrito, 2 bolsas' }));
    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    expect(await screen.findByLabelText('Número de la tarjeta')).toHaveValue('');
    expect(screen.queryByText(/Recuperamos tu pedido/)).not.toBeInTheDocument();
  });

  it.each([
    ['text that is not JSON', '{this is not json'],
    ['JSON of another shape', JSON.stringify({ cart: 'no', checkout: 7 })],
    ['a null', 'null'],
    ['an empty cart line with a negative quantity', JSON.stringify({ cart: { lines: [{ quantity: -1 }] } })],
  ])('corrupt saved data (%s) starts a clean app without errors', async (_name, junk) => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = memoryStorage();
    storage.set(PROGRESS_KEY, junk);
    storage.set(DELIVERY_KEY, junk);
    storage.set(FAKE_DB_KEY, junk);

    const { user, store } = renderApp({ storage });

    expect(await screen.findByRole('heading', { level: 3, name: 'Geisha' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Abrir el carrito, 0 bolsas' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([]);
    expect(store.getState().checkout.delivery).toBeNull();
    expect(store.getState().payment.current).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa de Pink Bourbon al carrito' }));
    await waitFor(() => {
      expect(parsedStorage(storage.dump())[PROGRESS_KEY]).toMatchObject({
        cart: { lines: [{ productId: PINK, quantity: 1 }] },
      });
    });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

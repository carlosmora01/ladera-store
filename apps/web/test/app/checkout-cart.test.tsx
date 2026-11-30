import { describe, expect, it, jest } from '@jest/globals';
import { screen } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { cartActions } from '../../src/store/cart.slice';
import { PINK } from '../support/fake-store-harness';
import { money } from '../support/money-text';
import { seedCart } from '../support/app-checkout-flow';
import { saveSeed, seedPendingPayment } from '../support/progress-seeds';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;

jest.setTimeout(60_000);

describe('the cart screen', () => {
  it("Pink 2 in the cart shows 'Subtotal, 2 bolsas' and $ 136.000; Quitar leaves 'Tu carrito está vacío.'", async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user } = renderApp({ path: '/carrito', storage });

    const subtotal = await screen.findByText('Subtotal, 2 bolsas');
    expect(subtotal.nextElementSibling).toHaveTextContent(money('136.000'));

    await user.click(screen.getByRole('button', { name: 'Quitar Pink Bourbon' }));
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument();
  });

  it('changes the quantity with the stepper and stops at the stock of the lot', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    saveSeed(storage, now, [cartActions.itemAdded({ productId: 'geisha-narino', quantity: 2, stock: 3 })]);
    const { user, store } = renderApp({ path: '/carrito', storage, now: () => now });

    await user.click(await screen.findByRole('button', { name: 'Agregar una bolsa' }));
    expect(store.getState().cart.lines).toEqual([{ productId: 'geisha-narino', quantity: 3 }]);
    expect(screen.getByRole('button', { name: 'Agregar una bolsa' })).toBeDisabled();
  });

  it('closing the cart returns to the page behind it', async () => {
    const { user, router } = renderApp({ path: '/carrito', background: '/cafes/geisha-narino' });

    await user.click(await screen.findByRole('button', { name: 'Ver cafés' }));

    expect(pathname(router)).toBe('/cafes/geisha-narino');
  });

  it("'Pagar con tarjeta de crédito' opens /pago/datos with 'Pink Bourbon, 2 bolsas'", async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router } = renderApp({ path: '/carrito', storage });

    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    expect(pathname(router)).toBe('/pago/datos');
    expect(await screen.findByText('Pink Bourbon, 2 bolsas')).toBeInTheDocument();
  });

  it('with a pending payment the cart shows its reference instead of the pay button', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now: () => now });
    const { current } = await seedPendingPayment(storeApi, storage, now, [
      cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }),
    ]);
    const { user, router } = renderApp({ path: '/carrito', storage, storeApi, now: () => now });

    expect(
      await screen.findByText(new RegExp(`Tu pago ${current.reference} todavía se está confirmando`)),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pagar con tarjeta de crédito' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver estado' }));
    expect(pathname(router)).toBe(`/pago/${current.transactionId}`);
  });
});

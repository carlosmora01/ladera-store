import { describe, expect, it } from '@jest/globals';
import { screen, waitFor } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import { fillCard, fillDelivery, reachSummary, seedCart } from '../support/app-checkout-flow';
import { PINK } from '../support/fake-store-harness';
import { renderApp } from '../support/render-app';

const PAYMENT_PATH = /^\/pago\/[0-9a-f-]{36}$/;
const payButton = () => screen.findByRole('button', { name: /^Pagar \$/ });

const instantApi = (storage: MemoryStorage) => createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });

describe('the payment screen when the payment settles before the navigation ends', () => {
  it('shows an approved payment with its own exits and countdown, and no notice on top', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router, store } = renderApp({ path: '/carrito', storage, storeApi: instantApi(storage) });
    await reachSummary(user);

    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(PAYMENT_PATH);
    expect(screen.getByText('Volvemos solos en 20 s.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a la tienda' })).toBeInTheDocument();
    await waitFor(() => {
      expect(store.getState().payment.lastSettled?.toastPending).toBe(false);
    });
    expect(screen.queryByText(/quedó aprobado/)).not.toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([]);
  });

  it('shows a declined payment with the retry', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router, store } = renderApp({ path: '/carrito', storage, storeApi: instantApi(storage) });
    await reachSummary(user, { card: '4111111111111111' });

    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago rechazado' })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(PAYMENT_PATH);
    expect(screen.getByRole('button', { name: 'Intentar con otra tarjeta' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
  });

  it('shows a direct purchase approved at once with the way back to the coffee', async () => {
    const storage = memoryStorage();
    const { user } = renderApp({
      path: `/cafes/${PINK}`,
      storage,
      storeApi: instantApi(storage),
    });
    await screen.findByRole('heading', { level: 1, name: 'Pink Bourbon' });
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await screen.findByRole('heading', { name: 'Datos de entrega' });
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));

    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a Pink Bourbon' })).toBeInTheDocument();
  });
});

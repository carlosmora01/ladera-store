import { describe, expect, it, jest } from '@jest/globals';
import { act, screen } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import { fillCard, fillDelivery, reachSummary, seedCart } from '../support/app-checkout-flow';
import { renderApp } from '../support/render-app';

jest.setTimeout(60_000);

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;
const PAYMENT_PATH = /^\/pago\/[0-9a-f-]{36}$/;
const payButton = (total: string) =>
  screen.findByRole('button', { name: new RegExp(`^Pagar \\$\\s*${total}$`) });

describe('paying with a double that settles at once', () => {
  const instantApi = (storage: MemoryStorage) =>
    createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
  const settleTime = () =>
    act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 60);
      });
    });

  it('an approval that arrives before the navigation still lands on /pago/{id}', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = instantApi(storage);
    const { user, router, store } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);

    await user.click(await payButton('147\.900'));
    await settleTime();

    expect(pathname(router)).toMatch(PAYMENT_PATH);
    expect(store.getState().payment.lastSettled?.status).toBe('APPROVED');
    expect(store.getState().cart.lines).toEqual([]);
    expect(storeApi.transactions()).toHaveLength(1);
  });

  it('a decline that arrives before the navigation still lands on /pago/{id}', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router, store } = renderApp({ path: '/carrito', storage, storeApi: instantApi(storage) });
    await reachSummary(user, { card: '4111111111111111' });

    await user.click(await payButton('147\.900'));
    await settleTime();

    expect(pathname(router)).toMatch(PAYMENT_PATH);
    expect(store.getState().payment.lastSettled?.status).toBe('DECLINED');
  });

  it('a direct purchase approved at once lands on /pago/{id} too', async () => {
    const storage = memoryStorage();
    const { user, router, store } = renderApp({
      path: '/cafes/pink-bourbon-huila',
      storage,
      storeApi: instantApi(storage),
    });
    await screen.findByRole('heading', { level: 1, name: 'Pink Bourbon' });
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));

    await user.click(await payButton('79\.900'));
    await settleTime();

    expect(pathname(router)).toMatch(PAYMENT_PATH);
    expect(store.getState().payment.lastSettled?.status).toBe('APPROVED');
  });
});

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen, waitFor, within } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { newIdempotencyKey } from '../../src/domain/ids';
import { StoreApiError } from '../../src/ports/port.errors';
import { cartActions } from '../../src/store/cart.slice';
import { PINK, PINK_LINES } from '../support/checkout-flow';
import { requestFor } from '../support/fake-store-harness';
import { renderPayment } from '../support/payment-app';
import { saveSeed } from '../support/progress-seeds';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;

afterEach(() => {
  jest.useRealTimers();
});

describe('the payment screen of this browser', () => {
  it('processing, then Pago aprobado with Bolsas 2, and the cart loses what was bought', async () => {
    jest.useFakeTimers();
    const { store } = await renderPayment({ processingMs: 400 });

    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();

    expect(screen.getByText('Bolsas').nextElementSibling).toHaveTextContent('2');
    expect(store.getState().cart.lines).toEqual([]);
    expect(store.getState().payment.current).toBeNull();
  });

  it("'Volver a la tienda' shows 'Quedan 22' on Pink Bourbon and the purchase notice", async () => {
    const { user, router } = await renderPayment();

    await user.click(await screen.findByRole('button', { name: 'Volver a la tienda' }));

    expect(pathname(router)).toBe('/');
    const name = await screen.findByRole('heading', { level: 3, name: /Pink Bourbon/ });
    const card = name.closest('article');
    if (!card) throw new Error('The coffee has no card');
    expect(await within(card).findByText('Quedan 22')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Compraste 2 bolsas de Pink Bourbon. Ya estamos preparando tu envío.',
    );
  });

  it("the 20 s countdown returns to the store only for this browser's payment", async () => {
    jest.useFakeTimers();
    const { router } = await renderPayment();

    expect(await screen.findByText('Volvemos solos en 20 s.')).toBeInTheDocument();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(20_000);
    });

    await waitFor(() => {
      expect(pathname(router)).toBe('/');
    });
  });

  it("'Quedarme aquí' cancels the countdown and the page stays", async () => {
    jest.useFakeTimers();
    const { user, router } = await renderPayment();
    await user.click(await screen.findByRole('button', { name: 'Quedarme aquí' }));

    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });

    expect(pathname(router)).toMatch(/^\/pago\/[0-9a-f-]{36}$/);
    expect(screen.queryByText(/Volvemos solos/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
  });

  it('on a direct purchase the way back is the coffee', async () => {
    const { user, router } = await renderPayment({
      source: { type: 'direct', productId: PINK, quantity: 2 },
    });

    await user.click(await screen.findByRole('button', { name: 'Volver a Pink Bourbon' }));

    expect(pathname(router)).toBe(`/cafes/${PINK}`);
  });

  it('declined: Pago rechazado, the cart intact, and retry opens /pago/datos without a card', async () => {
    const { user, router, store } = await renderPayment({ cardLast4: '1111' });

    expect(await screen.findByRole('heading', { name: 'Pago rechazado' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual(PINK_LINES);

    await user.click(screen.getByRole('button', { name: 'Intentar con otra tarjeta' }));

    expect(pathname(router)).toBe('/pago/datos');
    expect(router.state.location.state).toEqual({ background: { pathname: '/' } });
    expect(store.getState().checkout.card).toBeNull();
    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
  });

  it('a retry of a direct purchase keeps the coffee behind the details', async () => {
    const { user, router } = await renderPayment({
      cardLast4: '1111',
      source: { type: 'direct', productId: PINK, quantity: 2 },
    });

    await user.click(await screen.findByRole('button', { name: 'Intentar con otra tarjeta' }));

    expect(router.state.location.state).toEqual({ background: { pathname: `/cafes/${PINK}` } });
  });

  it("a new app on the same storage in the middle of the payment reaches 'Pago aprobado'", async () => {
    jest.useFakeTimers();
    const first = await renderPayment({ processingMs: 120 });
    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();
    first.unmount();

    const second = renderApp({ storage: first.storage, storeApi: first.storeApi });
    expect(second.store.getState().payment.current?.transactionId).toBe(first.transaction.id);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() => {
      expect(second.store.getState().payment.lastSettled).toMatchObject({ status: 'APPROVED' });
    });
    await act(() => second.router.navigate(`/pago/${first.transaction.id}`));

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
  });

  it('dismisses the settled notice of its own payment', async () => {
    const { store } = await renderPayment();

    await screen.findByRole('heading', { name: 'Pago aprobado' });

    await waitFor(() => {
      expect(store.getState().payment.lastSettled?.toastPending).toBe(false);
    });
  });
});

describe('the payment screen of somebody else, or of a payment that is not in this browser', () => {
  it('an old link shows its status without touching the cart or counting down', async () => {
    const storage = memoryStorage();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
    const request = await requestFor(storeApi, PINK_LINES, 'tok_fake_old00000_4242');
    const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());
    saveSeed(storage, Date.now(), [cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 5 })]);

    const { store } = renderApp({ path: `/pago/${transaction.id}`, storage, storeApi });

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(screen.queryByText(/Volvemos solos/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Intentar con otra tarjeta' })).not.toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 3 }]);
  });

  it('a link of a failed payment offers no retry', async () => {
    const storage = memoryStorage();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
    const request = await requestFor(storeApi, PINK_LINES, 'tok_fake_old00000_1111');
    const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());

    renderApp({ path: `/pago/${transaction.id}`, storage, storeApi });

    expect(await screen.findByRole('heading', { name: 'Pago rechazado' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Intentar con otra tarjeta' })).not.toBeInTheDocument();
  });

  it("/pago/{unknown} says 'No encontramos ese pago.' and goes back to the catalog", async () => {
    const { user, router } = renderApp({ path: '/pago/does-not-exist' });

    expect(await screen.findByRole('heading', { name: 'No encontramos ese pago.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ir al catálogo' }));

    expect(pathname(router)).toBe('/');
  });

  it("/pago/{garbage} that the API rejects as malformed says 'No encontramos ese pago.' too", async () => {
    const real = createFakeStoreApi({ storage: memoryStorage(), latencyMs: 0, processingMs: 0 });
    const storeApi = {
      ...real,
      getTransaction: () => Promise.reject(new StoreApiError('VALIDATION_FAILED', 400)),
    };
    renderApp({ path: '/pago/not-an-id', storeApi });

    expect(await screen.findByRole('heading', { name: 'No encontramos ese pago.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('a failed read of the payment can be retried', async () => {
    const storage = memoryStorage();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
    const request = await requestFor(storeApi, PINK_LINES, 'tok_fake_old00000_4242');
    const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());
    storeApi.failNext('getTransaction');
    const { user } = renderApp({ path: `/pago/${transaction.id}`, storage, storeApi });

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
  });
});

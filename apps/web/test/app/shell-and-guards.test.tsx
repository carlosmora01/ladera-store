import { describe, expect, it, jest } from '@jest/globals';
import { act, screen, waitFor, within } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { seedApprovedPurchase, seedPendingPayment } from '../support/progress-seeds';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;

describe('the shell', () => {
  it('/carrito by URL draws over the catalog, which is inert', async () => {
    const { router } = renderApp({ path: '/carrito' });

    const background = await screen.findByRole('heading', { name: 'Cafés de un solo lote' });
    expect(background.closest('[inert]')).not.toBeNull();
    expect(pathname(router)).toBe('/carrito');
  });

  it('keeps the page inert only while an overlay is open', async () => {
    const { router } = renderApp();
    const heading = await screen.findByRole('heading', { name: 'Cafés de un solo lote' });
    expect(heading.closest('[inert]')).toBeNull();

    await act(() => router.navigate('/carrito'));
    await waitFor(() => {
      expect(heading.closest('[inert]')).not.toBeNull();
    });

    await act(() => router.navigate('/'));
    await waitFor(() => {
      expect(heading.closest('[inert]')).toBeNull();
    });
  });

  it('opening the cart from a coffee keeps that coffee behind it', async () => {
    const { user, router } = renderApp({ path: '/cafes/geisha-narino' });
    await screen.findByRole('heading', { level: 1, name: 'Geisha' });

    await user.click(screen.getByRole('button', { name: 'Abrir el carrito, 0 bolsas' }));

    expect(pathname(router)).toBe('/carrito');
    expect(router.state.location.state).toEqual({ background: { pathname: '/cafes/geisha-narino' } });
    expect(screen.getByRole('heading', { level: 1, name: 'Geisha' })).toBeInTheDocument();
  });

  it('scrolls to the top on a new page but not when an overlay opens or closes', async () => {
    const scrollTo = jest.spyOn(window, 'scrollTo');
    const { router } = renderApp();
    await screen.findByRole('heading', { name: 'Cafés de un solo lote' });
    scrollTo.mockClear();

    await act(() => router.navigate('/carrito', { state: { background: { pathname: '/' } } }));
    await act(() => router.navigate('/'));
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => router.navigate('/cafes/geisha-narino'));
    await waitFor(() => {
      expect(scrollTo).toHaveBeenCalledWith(0, 0);
    });
    scrollTo.mockRestore();
  });

  it('with a saved pending payment the header marks Mi pedido', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now: () => now });
    await seedPendingPayment(storeApi, storage, now);
    renderApp({ storage, storeApi, now: () => now });

    expect(await screen.findByRole('button', { name: /Mi pedido/ })).toHaveAttribute(
      'title',
      'Tienes un pago en proceso',
    );
  });
});

describe('the settled payment notice', () => {
  it('announces an approved payment and Ver pedido opens Mi pedido with its reference', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedApprovedPurchase(storage, now);
    const { user, router, store } = renderApp({ storage, now: () => now });

    expect(
      await screen.findByText('Tu pago LAD-7K2Q9DXM4P quedó aprobado. Ya estamos preparando tu café.'),
    ).toBeInTheDocument();
    const toast = screen.getByText(/Tu pago LAD-7K2Q9DXM4P quedó aprobado/).closest('[role="status"]');
    if (!(toast instanceof HTMLElement)) throw new Error('The notice is missing');
    await user.click(within(toast).getByRole('button', { name: 'Ver pedido' }));

    expect(pathname(router)).toBe('/pedido');
    expect(store.getState().payment.lastSettled?.toastPending).toBe(false);
    expect(store.getState().order.query).toEqual({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' });
  });

  it('is not shown on the payment page itself, and stops being pending there', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const { transaction } = seedApprovedPurchase(storage, now);
    const { store } = renderApp({ storage, now: () => now, path: `/pago/${transaction.id}` });

    await waitFor(() => {
      expect(store.getState().payment.lastSettled?.toastPending).toBe(false);
    });
    expect(screen.queryByText(/quedó aprobado/)).not.toBeInTheDocument();
  });
});

describe('the guards', () => {
  it('/pago/resumen in a clean browser goes to /carrito', async () => {
    const { router } = renderApp({ path: '/pago/resumen' });

    await waitFor(() => {
      expect(pathname(router)).toBe('/carrito');
    });
    expect(router.state.location.state).toEqual({ background: { pathname: '/' } });
  });

  it('/pago/datos in a clean browser goes to /carrito', async () => {
    const { router } = renderApp({ path: '/pago/datos', background: '/cafes/geisha-narino' });

    await waitFor(() => {
      expect(pathname(router)).toBe('/carrito');
    });
    expect(router.state.location.state).toEqual({ background: { pathname: '/cafes/geisha-narino' } });
  });

  it('/pago/datos with a pending payment goes to /pago/{id}', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now: () => now });
    const { transaction } = await seedPendingPayment(storeApi, storage, now);
    const { router } = renderApp({ path: '/pago/datos', storage, storeApi, now: () => now });

    await waitFor(() => {
      expect(pathname(router)).toBe(`/pago/${transaction.id}`);
    });
  });

  it('/pago/resumen with a pending payment goes to /pago/{id}', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now: () => now });
    const { transaction } = await seedPendingPayment(storeApi, storage, now);
    const { router } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

    await waitFor(() => {
      expect(pathname(router)).toBe(`/pago/${transaction.id}`);
    });
  });
});

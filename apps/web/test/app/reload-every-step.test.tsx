import { describe, expect, it } from '@jest/globals';
import { act, screen, waitFor } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { fillCard, fillDelivery, reachSummary } from '../support/app-checkout-flow';
import { PINK } from '../support/fake-store-harness';
import { reload } from '../support/reload';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;
const PAYMENT_PATH = /^\/pago\/[0-9a-f-]{36}$/;
const payButton = () => screen.findByRole('button', { name: /^Pagar \$/ });

/** Un navegador que ya agregó una bolsa de Pink Bourbon desde el catálogo. */
async function withOneBag(clock = { now: Date.now() }) {
  const storage = memoryStorage();
  const storeApi = createFakeStoreApi({
    storage,
    latencyMs: 0,
    processingMs: 2_000,
    now: () => clock.now,
  });
  const app = renderApp({ storage, storeApi, now: () => clock.now });
  await app.user.click(
    await screen.findByRole('button', { name: 'Agregar una bolsa de Pink Bourbon al carrito' }),
  );
  return { app, clock };
}

describe('a reload at every step keeps the place', () => {
  it('the catalog keeps the cart', async () => {
    const { app } = await withOneBag();

    const again = reload(app);

    expect(await screen.findByRole('button', { name: 'Abrir el carrito, 1 bolsa' })).toBeInTheDocument();
    expect(again.store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    expect(pathname(again.router)).toBe('/');
  });

  it('/carrito keeps the page behind it and what was in the cart', async () => {
    const { app } = await withOneBag();
    await app.user.click(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' }));
    expect(pathname(app.router)).toBe('/carrito');

    const again = reload(app);

    expect(await screen.findByText('Subtotal, 1 bolsa')).toBeInTheDocument();
    expect(pathname(again.router)).toBe('/carrito');
    expect(again.router.state.location.state).toEqual({ background: { pathname: '/' } });
  });

  it('/pago/datos at the delivery step stays open over the cart, which is intact, and the purchase can go on', async () => {
    const { app } = await withOneBag();
    await app.user.click(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' }));
    await app.user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(app.user);
    await app.user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await screen.findByRole('heading', { name: 'Datos de entrega' });

    const again = reload(app);

    expect(await screen.findByLabelText('Número de la tarjeta')).toHaveValue('');
    expect(pathname(again.router)).toBe('/pago/datos');
    expect(again.router.state.location.state).toEqual({ background: { pathname: '/' } });
    expect(again.store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);

    await fillCard(again.user);
    await again.user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await screen.findByRole('heading', { name: 'Datos de entrega' });
    await fillDelivery(again.user);
    await again.user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
    expect(await screen.findByRole('heading', { name: 'Revisa tu pedido' })).toBeInTheDocument();
  });

  it('/pago/resumen comes back with the card, the delivery and the contracts, ready to pay', async () => {
    const { app } = await withOneBag();
    await app.user.click(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' }));
    await reachSummary(app.user);
    expect(pathname(app.router)).toBe('/pago/resumen');

    const again = reload(app);

    expect(await screen.findByRole('heading', { name: 'Revisa tu pedido' })).toBeInTheDocument();
    expect(await payButton()).toBeEnabled();
    expect(pathname(again.router)).toBe('/pago/resumen');
    expect(again.store.getState().checkout.card?.last4).toBe('4242');
    expect(again.store.getState().checkout.delivery?.fullName).toBe('Ana Gómez');
  });

  it('/pago/{id} in the middle of the payment resumes, and settles when the backend does', async () => {
    const { app, clock } = await withOneBag();
    await app.user.click(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' }));
    await reachSummary(app.user);
    await app.user.click(await payButton());
    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();
    const id = pathname(app.router);
    expect(id).toMatch(PAYMENT_PATH);

    const again = reload(app, { now: () => clock.now });

    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();
    expect(pathname(again.router)).toBe(id);
    expect(again.store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    clock.now += 3_000;
    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    await waitFor(() => {
      expect(again.store.getState().cart.lines).toEqual([]);
    });
  });

  it('/pago/{id} of a settled payment still shows its result', async () => {
    const { app, clock } = await withOneBag();
    await app.user.click(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' }));
    await reachSummary(app.user);
    await app.user.click(await payButton());
    await screen.findByRole('heading', { name: 'Procesando tu pago' });
    await act(async () => {
      clock.now += 3_000;
      await Promise.resolve();
    });
    await screen.findByRole('heading', { name: 'Pago aprobado' });

    reload(app, { now: () => clock.now });

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
  });
});

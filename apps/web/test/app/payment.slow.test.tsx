import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen, waitFor, within } from '@testing-library/react';

import { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { renderPayment } from '../support/payment-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;

// Sondeo de un segundo: con 5 ms, avanzar 45 s correría miles de consultas.
const SLOW_CARD = { cardLast4: '0002', timing: { normalMs: 1_000, slowMs: 1_000 } } as const;

afterEach(() => {
  jest.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('a slow payment', () => {
  it('back is held during the first 15 s; then the slow exits appear', async () => {
    jest.useFakeTimers();
    const { router, transaction } = await renderPayment(SLOW_CARD);
    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();

    await act(() => router.navigate('/'));
    expect(pathname(router)).toBe(`/pago/${transaction.id}`);
    expect(screen.queryByRole('button', { name: 'Ver el estado en Mi pedido' })).not.toBeInTheDocument();

    await advance(PAYMENT_TIMING.slowAfterMs - 1_000);
    expect(screen.getByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();

    await advance(1_000);
    expect(await screen.findByRole('heading', { name: 'Tu pago sigue en proceso' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver el estado en Mi pedido' })).toBeInTheDocument();

    await act(() => router.navigate('/'));
    expect(pathname(router)).toBe('/');
  });

  it('the time comes from the watcher timing and not from a number of its own', async () => {
    jest.useFakeTimers();
    await renderPayment(SLOW_CARD);
    await screen.findByRole('heading', { name: 'Procesando tu pago' });

    await advance(PAYMENT_TIMING.slowAfterMs);

    expect(await screen.findByRole('heading', { name: 'Tu pago sigue en proceso' })).toBeInTheDocument();
  });

  it('leaving a slow payment: the header marks it, /pago/datos redirects to it, and the settled toast offers Ver pedido', async () => {
    jest.useFakeTimers();
    const { user, router, transaction } = await renderPayment(SLOW_CARD);
    await screen.findByRole('heading', { name: 'Procesando tu pago' });
    await advance(PAYMENT_TIMING.slowAfterMs);
    await user.click(await screen.findByRole('button', { name: 'Volver a la tienda' }));

    expect(pathname(router)).toBe('/');
    expect(await screen.findByRole('button', { name: /Mi pedido/ })).toHaveAttribute(
      'title',
      'Tienes un pago en proceso',
    );

    await act(() => router.navigate('/pago/datos'));
    expect(pathname(router)).toBe(`/pago/${transaction.id}`);
    await act(() => router.navigate('/'));

    // El fake aprueba a los 45 s; el aviso dura 9 s y aquí aún está.
    await advance(45_000 - PAYMENT_TIMING.slowAfterMs + 2_000);
    const toast = (await screen.findByText(/quedó aprobado/)).closest('[role="status"]');
    if (!(toast instanceof HTMLElement)) throw new Error('The settled notice is missing');

    await user.click(within(toast).getByRole('button', { name: 'Ver pedido' }));
    expect(pathname(router)).toBe('/pedido');
    expect(screen.getByLabelText('Referencia')).toHaveValue(transaction.reference);
  });

  it('Ver el estado en Mi pedido opens Mi pedido with the reference and the email', async () => {
    jest.useFakeTimers();
    const { user, router, transaction } = await renderPayment(SLOW_CARD);
    await screen.findByRole('heading', { name: 'Procesando tu pago' });
    await advance(PAYMENT_TIMING.slowAfterMs);

    await user.click(await screen.findByRole('button', { name: 'Ver el estado en Mi pedido' }));

    expect(pathname(router)).toBe('/pedido');
    await waitFor(() => {
      expect(screen.getByLabelText('Referencia')).toHaveValue(transaction.reference);
    });
    expect(screen.getByLabelText('Correo de la compra')).toHaveValue('Ana@Correo.com');
  });

  it("somebody else's pending payment is slow from the first render", async () => {
    jest.useFakeTimers();
    const own = await renderPayment(SLOW_CARD);
    own.unmount();
    // El mismo pago, abierto en un navegador que no lo tiene en curso.
    const { renderApp } = await import('../support/render-app');
    const { memoryStorage } = await import('../../src/adapters/storage/memory.storage');
    renderApp({
      path: `/pago/${own.transaction.id}`,
      storage: memoryStorage(),
      storeApi: own.storeApi,
      timing: SLOW_CARD.timing,
    });

    expect(await screen.findByRole('heading', { name: 'Tu pago sigue en proceso' })).toBeInTheDocument();
  });
});

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { newIdempotencyKey } from '../../src/domain/ids';
import { PINK_LINES } from '../support/checkout-flow';
import { requestFor } from '../support/fake-store-harness';
import { renderApp } from '../support/render-app';

afterEach(() => {
  jest.useRealTimers();
});

async function orderWith(cardLast4: '4242' | '0002', options: { slowProcessingMs?: number } = {}) {
  const storage = memoryStorage();
  const storeApi = createFakeStoreApi({
    storage,
    latencyMs: 0,
    processingMs: 0,
    slowProcessingMs: options.slowProcessingMs ?? 45_000,
  });
  const request = await requestFor(storeApi, PINK_LINES, `tok_fake_ord00000_${cardLast4}`);
  const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());
  return { storage, storeApi, transaction, email: request.customer.email };
}

const reference = () => screen.getByLabelText('Referencia');
const email = () => screen.getByLabelText('Correo de la compra');
// El estado vive en la cabecera del pedido; la línea de tiempo repite el texto.
const STATUS = { selector: 'header span' };

async function search(user: ReturnType<typeof renderApp>['user'], ref: string, mail: string) {
  await user.clear(reference());
  await user.type(reference(), ref);
  await user.clear(email());
  await user.type(email(), mail);
  await user.click(screen.getByRole('button', { name: 'Consultar' }));
}

describe('Mi pedido', () => {
  it('Mi pedido finds the order by reference and email and refreshes it while PENDING', async () => {
    jest.useFakeTimers();
    const {
      storage,
      storeApi,
      transaction,
      email: buyer,
    } = await orderWith('0002', { slowProcessingMs: 10_000 });
    const { user } = renderApp({ path: '/pedido', storage, storeApi, now: Date.now });

    await search(user, transaction.reference, buyer);
    expect(await screen.findByText('Pago en proceso', STATUS)).toBeInTheDocument();
    expect(screen.queryByText('Buscando tu pedido…')).not.toBeInTheDocument();

    for (let second = 0; second < 12; second += 1) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000);
      });
      expect(screen.queryByText('Buscando tu pedido…')).not.toBeInTheDocument();
      expect(screen.getByText(transaction.reference)).toBeInTheDocument();
    }

    expect(await screen.findByText('Pago aprobado', STATUS)).toBeInTheDocument();
  });

  it('asks again every 5 s while the order is PENDING', async () => {
    jest.useFakeTimers();
    const {
      storage,
      storeApi,
      transaction,
      email: buyer,
    } = await orderWith('0002', { slowProcessingMs: 60_000 });
    const lookUp = jest.spyOn(storeApi, 'lookUpTransaction');
    const { user } = renderApp({ path: '/pedido', storage, storeApi, now: Date.now });
    await search(user, transaction.reference, buyer);
    await screen.findByText('Pago en proceso', STATUS);
    expect(lookUp).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(4_000);
    });
    expect(lookUp).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_500);
    });
    expect(lookUp).toHaveBeenCalledTimes(2);
  });

  it('a wrong email shows the not-found text', async () => {
    const { storage, storeApi, transaction } = await orderWith('4242');
    const { user } = renderApp({ path: '/pedido', storage, storeApi });

    await search(user, transaction.reference, 'otra@example.com');

    expect(
      await screen.findByText(
        'No encontramos un pedido con esa referencia y ese correo. Revisa los dos datos e inténtalo de nuevo.',
      ),
    ).toBeInTheDocument();
  });

  it('a reload on /pedido repeats the last query', async () => {
    const { storage, storeApi, transaction, email: buyer } = await orderWith('4242');
    const first = renderApp({ path: '/pedido', storage, storeApi });
    await search(first.user, transaction.reference, buyer);
    expect(await screen.findByText('Pago aprobado', STATUS)).toBeInTheDocument();
    first.unmount();

    renderApp({ path: '/pedido', storage, storeApi });

    expect(await screen.findByText('Pago aprobado', STATUS)).toBeInTheDocument();
    expect(reference()).toHaveValue(transaction.reference);
    expect(email()).toHaveValue(buyer);
  });

  it('a failed search says so and searching again repeats it', async () => {
    const { storage, storeApi, transaction, email: buyer } = await orderWith('4242');
    storeApi.failNext('lookUpTransaction');
    const { user } = renderApp({ path: '/pedido', storage, storeApi });

    await search(user, transaction.reference, buyer);
    expect(
      await screen.findByText('No pudimos consultar tu pedido. Revisa la conexión e inténtalo de nuevo.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByText('Pago aprobado', STATUS)).toBeInTheDocument();
  });

  it('searches again with another email and does not keep showing the old order', async () => {
    const { storage, storeApi, transaction, email: buyer } = await orderWith('4242');
    const { user } = renderApp({ path: '/pedido', storage, storeApi });
    await search(user, transaction.reference, buyer);
    expect(await screen.findByText('Pago aprobado', STATUS)).toBeInTheDocument();

    await search(user, transaction.reference, 'otra@example.com');

    expect(await screen.findByText(/No encontramos un pedido/)).toBeInTheDocument();
    expect(screen.queryByText('Pago aprobado', STATUS)).not.toBeInTheDocument();
  });
});

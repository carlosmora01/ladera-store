import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Location } from 'react-router';

import { CrashRoute } from '../../src/app/CrashRoute';
import { resolveBackground } from '../../src/app/navigation';
import { usePorts, PortsProvider } from '../../src/app/ports-context';
import { OVERLAY_PATHS, ROUTE_PATTERNS, routes } from '../../src/app/routes';
import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { newIdempotencyKey } from '../../src/domain/ids';
import { makeStubPorts } from '../support/stub-ports';

const locationOf = (pathname: string, state: unknown = null): Location => ({
  pathname,
  search: '',
  hash: '',
  state,
  key: 'test',
});

const lastSegment = (path: string): string => path.split('/').at(-1) ?? '';

describe('resolveBackground', () => {
  it('uses the state, then the product for a direct purchase, then /', () => {
    const direct = { type: 'direct', productId: 'geisha-narino', quantity: 2 } as const;
    const cart = { type: 'cart' } as const;
    const withState = locationOf('/pago/datos', { background: { pathname: '/cafes/sidra-antioquia' } });

    expect(resolveBackground(withState, direct)).toEqual({ pathname: '/cafes/sidra-antioquia' });
    expect(resolveBackground(locationOf('/pago/datos'), direct)).toEqual({
      pathname: '/cafes/geisha-narino',
    });
    expect(resolveBackground(locationOf('/pago/datos'), cart)).toEqual({ pathname: '/' });
  });

  it('ignores a state that does not have the shape of a background', () => {
    const cart = { type: 'cart' } as const;

    expect(resolveBackground(locationOf('/carrito', { background: 3 }), cart)).toEqual({ pathname: '/' });
    expect(resolveBackground(locationOf('/carrito', { background: { pathname: 4 } }), cart)).toEqual({
      pathname: '/',
    });
    expect(resolveBackground(locationOf('/carrito', 'x'), cart)).toEqual({ pathname: '/' });
  });
});

describe('the routes', () => {
  it('has a single catch-all route with the shell and the crash screen', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0]?.path).toBe('*');
    expect(routes[0]?.element).toBeDefined();
    expect(routes[0]?.errorElement).toBeDefined();
    expect(OVERLAY_PATHS).toEqual(['/carrito', '/pago/datos', '/pago/resumen']);
  });

  it('no route ends in a segment with a dot', () => {
    const transactionId = newIdempotencyKey();
    const ids = FAKE_CATALOG.map((product) => product.id);

    for (const pattern of ROUTE_PATTERNS) expect(lastSegment(pattern)).not.toContain('.');
    for (const id of [...ids, transactionId]) {
      expect(lastSegment(`/cafes/${id}`)).not.toContain('.');
      expect(lastSegment(`/pago/${id}`)).not.toContain('.');
    }
    expect(ROUTE_PATTERNS).toEqual(
      expect.arrayContaining(['/', '/cafes/:productId', '/pedido', '/pago/:transactionId', '/carrito']),
    );
  });

  it('a generated transaction id of the double has no dot either', async () => {
    const api = createFakeStoreApi({ latencyMs: 0, processingMs: 0 });
    const quote = await api.quoteOrder([{ productId: 'pink-bourbon-huila', quantity: 1 }]);
    const { transaction } = await api.placeOrder(
      {
        items: [{ productId: 'pink-bourbon-huila', quantity: 1 }],
        expectedTotalInCents: quote.totalInCents,
        customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
        shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
        payment: {
          cardToken: 'tok_fake_abcd1234_4242',
          installments: 1,
          acceptanceToken: 'fake-end-user-policy',
          personalAuthToken: 'fake-personal-data-auth',
        },
      },
      newIdempotencyKey(),
    );

    expect(transaction.id).not.toContain('.');
  });
});

describe('CrashRoute', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('says Algo salió mal and reloads from its button', async () => {
    const user = userEvent.setup();
    const reload = jest.fn();
    render(<CrashRoute reload={reload} />);

    expect(screen.getByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Recargar la página' }));

    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('the ports context', () => {
  it('gives the ports to whoever asks inside the provider', () => {
    const { ports } = makeStubPorts();
    let received: unknown = null;
    function Probe() {
      received = usePorts();
      return null;
    }

    render(
      <PortsProvider ports={ports}>
        <Probe />
      </PortsProvider>,
    );

    expect(received).toBe(ports);
  });

  it('fails clearly without a provider', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    function Probe() {
      usePorts();
      return null;
    }

    expect(() => render(<Probe />)).toThrow('usePorts must be used inside a PortsProvider');
  });
});

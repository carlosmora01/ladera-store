import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { StoreHeader } from '../../../src/ui/kit/StoreHeader';

const noop = () => undefined;

type HeaderProps = Parameters<typeof StoreHeader>[0];

const header = (props: Partial<HeaderProps> = {}) => (
  <MemoryRouter>
    <StoreHeader cartCount={0} onOpenCart={noop} onGoToCatalog={noop} onOpenOrder={noop} {...props} />
  </MemoryRouter>
);

describe('StoreHeader', () => {
  it("marks Mi pedido with 'Tienes un pago en proceso' while a payment is pending", () => {
    render(header({ paymentPending: true }));

    const order = screen.getByRole('button', { name: /Mi pedido/ });
    expect(order).toHaveAttribute('title', 'Tienes un pago en proceso');
    expect(order).toHaveAccessibleName(/^Mi pedido\s*, tienes un pago en proceso$/);
  });

  it('does not mention a payment when none is pending', () => {
    render(header());

    const order = screen.getByRole('button', { name: 'Mi pedido' });
    expect(order).not.toHaveAttribute('title');
    expect(screen.queryByText(/pago en proceso/)).not.toBeInTheDocument();
  });

  it('aria-current on Mi pedido', () => {
    const { rerender } = render(header());
    expect(screen.getByRole('button', { name: 'Mi pedido' })).not.toHaveAttribute('aria-current');

    rerender(header({ current: 'order' }));
    expect(screen.getByRole('button', { name: 'Mi pedido' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the cart, Mi pedido and the catalog from their controls', async () => {
    const user = userEvent.setup();
    const onOpenCart = jest.fn();
    const onOpenOrder = jest.fn();
    const onGoToCatalog = jest.fn();
    render(header({ cartCount: 2, onOpenCart, onOpenOrder, onGoToCatalog }));

    await user.click(screen.getByRole('button', { name: 'Abrir el carrito, 2 bolsas' }));
    await user.click(screen.getByRole('button', { name: 'Mi pedido' }));
    await user.click(screen.getByRole('link', { name: 'Cafés' }));

    expect(onOpenCart).toHaveBeenCalledTimes(1);
    expect(onOpenOrder).toHaveBeenCalledTimes(1);
    expect(onGoToCatalog).toHaveBeenCalledTimes(1);
  });

  it('has the announcement, the home link and the main navigation', () => {
    render(header());

    expect(screen.getByText('Tostamos cada lunes y enviamos a toda Colombia.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ladera, inicio' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('navigation', { name: 'Principal' })).toHaveTextContent('CafésEnvíosNosotros');
    expect(screen.getByRole('link', { name: 'Envíos' })).toHaveAttribute('href', '#envios');
    expect(screen.getByRole('link', { name: 'Nosotros' })).toHaveAttribute('href', '#nosotros');
  });
});

import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PricedLine } from '../../../src/domain/cart';
import { CartPanel } from '../../../src/ui/checkout/CartPanel';
import { GEISHA, PINK_BOURBON } from '../../support/product-fixtures';
import { money } from '../../support/money-text';
import { photoVariant } from '../../../src/ui/kit/photo-variant';

const noop = () => undefined;

const line = (product: typeof GEISHA, quantity: number): PricedLine => ({
  productId: product.id,
  quantity,
  product,
  lineTotalInCents: product.priceInCents * quantity,
});

type Props = Parameters<typeof CartPanel>[0];

const panel = (props: Partial<Props> = {}) => (
  <CartPanel
    lines={[line(GEISHA, 2)]}
    notice={null}
    onQuantityChange={noop}
    onRemove={noop}
    onDismissNotice={noop}
    onClose={noop}
    onCheckout={noop}
    pendingReference={null}
    onViewPending={noop}
    {...props}
  />
);

describe('CartPanel', () => {
  it("'Últimas 3 del lote' for Geisha", () => {
    render(panel());

    expect(screen.getByText('Últimas 3 del lote')).toBeInTheDocument();
  });

  it('words the last bag of a lot and hides the warning when there is plenty', () => {
    const { rerender } = render(panel({ lines: [line({ ...GEISHA, stock: 1 }, 1)] }));
    expect(screen.getByText('Queda 1 en el lote')).toBeInTheDocument();

    rerender(panel({ lines: [line(PINK_BOURBON, 1)] }));
    expect(screen.queryByText(/del lote|en el lote/)).not.toBeInTheDocument();
  });

  it('the stepper stops at the max', async () => {
    const user = userEvent.setup();
    const onQuantityChange = jest.fn();
    const { rerender } = render(panel({ lines: [line(GEISHA, 2)], onQuantityChange }));
    const group = () => screen.getByRole('group', { name: 'Cantidad de Geisha' });

    await user.click(within(group()).getByRole('button', { name: 'Agregar una bolsa' }));
    expect(onQuantityChange).toHaveBeenCalledWith('geisha-narino', 3);

    rerender(panel({ lines: [line(GEISHA, 3)], onQuantityChange }));
    expect(within(group()).getByRole('button', { name: 'Agregar una bolsa' })).toBeDisabled();
  });

  it('shows the photo of each coffee next to its line', () => {
    const { container } = render(panel({ lines: [line(GEISHA, 2), line(PINK_BOURBON, 1)] }));

    const photos = container.querySelectorAll('li img');
    expect(photos).toHaveLength(2);
    expect(photos[0]).toHaveAttribute('src', photoVariant(GEISHA.image, 192));
    expect(photos[1]).toHaveAttribute('src', photoVariant(PINK_BOURBON.image, 192));
    expect(photos[0]).toHaveAttribute('alt', '');
    expect(photos[0]).toHaveAttribute('width', '72');
    expect(photos[0]).toHaveAttribute('height', '72');
    expect(photos[0]).toHaveAttribute('loading', 'lazy');
    expect(photos[0]).toHaveAttribute('decoding', 'async');
  });

  it('shows each line with its price and the subtotal, from cents', () => {
    render(panel({ lines: [line(GEISHA, 2), line(PINK_BOURBON, 1)] }));

    expect(screen.getByText(/2 × \$\s*96\.000/)).toBeInTheDocument();
    expect(screen.getByText('Subtotal, 3 bolsas').nextElementSibling).toHaveTextContent(money('260.000'));
    expect(screen.getByText('3 bolsas')).toBeInTheDocument();
    expect(screen.getByText('La tarifa base y el envío se suman en el resumen.')).toBeInTheDocument();
  });

  it('shows the per-coffee limit at 5 bags', () => {
    const pink = { ...PINK_BOURBON, stock: 24 };
    const { rerender } = render(panel({ lines: [line(pink, 4)] }));
    expect(screen.queryByText(/Máximo 5 bolsas por café/)).not.toBeInTheDocument();

    rerender(panel({ lines: [line(pink, 5)] }));
    expect(screen.getByText('Máximo 5 bolsas por café')).toBeInTheDocument();
  });

  it('removes a line and goes to checkout', async () => {
    const user = userEvent.setup();
    const onRemove = jest.fn();
    const onCheckout = jest.fn();
    render(panel({ onRemove, onCheckout }));

    await user.click(screen.getByRole('button', { name: 'Quitar Geisha' }));
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    expect(onRemove).toHaveBeenCalledWith('geisha-narino');
    expect(onCheckout).toHaveBeenCalledTimes(1);
  });

  it('the notice can be dismissed', async () => {
    const user = userEvent.setup();
    const onDismissNotice = jest.fn();
    render(panel({ notice: 'Ajustamos tu pedido: Geisha se agotó.', onDismissNotice }));

    expect(screen.getByText('Ajustamos tu pedido: Geisha se agotó.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));

    expect(onDismissNotice).toHaveBeenCalledTimes(1);
  });

  it("empty says 'Tu carrito está vacío.' with 'Ver cafés'", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(panel({ lines: [], onClose }));

    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pagar con tarjeta de crédito' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver cafés' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a pending reference replaces the pay button with 'Ver estado'", async () => {
    const user = userEvent.setup();
    const onViewPending = jest.fn();
    render(panel({ pendingReference: 'LAD-7K2Q9DXM4P', onViewPending }));

    expect(screen.queryByRole('button', { name: 'Pagar con tarjeta de crédito' })).not.toBeInTheDocument();
    expect(screen.getByText(/Tu pago LAD-7K2Q9DXM4P todavía se está confirmando/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver estado' }));
    expect(onViewPending).toHaveBeenCalledTimes(1);
  });

  it('closes from the back button, the scrim and Escape', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const { container } = render(panel({ onClose }));

    await user.click(screen.getByRole('button', { name: 'Cerrar el carrito' }));
    const scrim = container.querySelector('.scrim');
    if (!scrim) throw new Error('The scrim is missing');
    await user.click(scrim);
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('is a modal dialog titled Tu carrito that takes the focus', () => {
    render(panel());

    expect(screen.getByRole('dialog', { name: 'Tu carrito' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('heading', { name: 'Tu carrito' })).toHaveFocus();
  });
});

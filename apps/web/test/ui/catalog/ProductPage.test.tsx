import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { ProductPage } from '../../../src/ui/catalog/ProductPage';
import { GEISHA, PINK_BOURBON, SIDRA, makeProduct } from '../../support/product-fixtures';
import { money } from '../../support/money-text';
import { photoVariant } from '../../../src/ui/kit/photo-variant';

const noop = () => undefined;

type Props = Parameters<typeof ProductPage>[0];

const page = (props: Partial<Props> = {}) => (
  <MemoryRouter>
    <ProductPage
      product={GEISHA}
      inCart={0}
      cartCount={0}
      otherProducts={[PINK_BOURBON, SIDRA]}
      lastPurchase={null}
      onBack={noop}
      onAdd={noop}
      onBuyNow={noop}
      onOpenCart={noop}
      onOpenProduct={noop}
      onOpenOrder={noop}
      onDismissNotice={noop}
      paymentPending={false}
      {...props}
    />
  </MemoryRouter>
);

const add = () => screen.getByRole('button', { name: 'Agregar una bolsa' });

describe('ProductPage', () => {
  it('prices come from cents', () => {
    render(page());

    expect(screen.getByText(money('96.000'), { selector: 'span' })).toHaveTextContent('$ 96.000');
    expect(screen.getByText('por bolsa')).toBeInTheDocument();
  });

  it('describes the coffee with its altitude, process and weight', () => {
    render(
      page({
        product: makeProduct({
          name: 'Sidra',
          altitudeMeters: 1750,
          process: 'Anaeróbico',
          presentationGrams: 340,
        }),
      }),
    );

    const specs = screen.getByText('Altura').closest('dl');
    expect(specs).toHaveTextContent('Altura1.750 m');
    expect(specs).toHaveTextContent('ProcesoAnaeróbico');
    expect(specs).toHaveTextContent('Peso340 g');
    expect(screen.getByRole('heading', { level: 1, name: 'Sidra' })).toBeInTheDocument();
  });

  it('shows the photo of the coffee with its stamp', () => {
    const { container } = render(page());

    expect(container.querySelector('main image')).toHaveAttribute('href', photoVariant(GEISHA.image, 640));
    expect(screen.getByRole('img', { name: 'Bolsa de café Geisha, lote 01' })).toBeInTheDocument();
  });

  it('adds the chosen quantity and toasts it', async () => {
    const user = userEvent.setup();
    const onAdd = jest.fn();
    render(page({ product: makeProduct({ name: 'Pink Bourbon', stock: 24 }), onAdd }));

    await user.click(add());
    await user.click(screen.getByRole('button', { name: 'Agregar al carrito' }));

    expect(onAdd).toHaveBeenCalledWith(2);
    expect(screen.getByText('Agregaste 2 bolsas de Pink Bourbon.')).toBeInTheDocument();
  });

  it("adding beyond the cart limit toasts 'Agregaste 3 bolsas de Geisha, el máximo para tu carrito. Quedan pocas y se apartan cuando pagas.'", async () => {
    const user = userEvent.setup();
    const onAdd = jest.fn();
    const geisha = { ...GEISHA, stock: 4 };
    render(page({ product: geisha, inCart: 1, onAdd }));

    await user.click(add());
    await user.click(add());
    await user.click(add());
    await user.click(screen.getByRole('button', { name: 'Agregar al carrito' }));

    expect(onAdd).toHaveBeenCalledWith(3);
    expect(
      screen.getByText(
        'Agregaste 3 bolsas de Geisha, el máximo para tu carrito. Quedan pocas y se apartan cuando pagas.',
      ),
    ).toBeInTheDocument();
  });

  it('toasts the per-coffee limit when the stock is not what caps the cart', async () => {
    const user = userEvent.setup();
    render(page({ product: { ...PINK_BOURBON, stock: 24 }, inCart: 3 }));

    await user.click(add());
    await user.click(add());
    await user.click(add());
    await user.click(screen.getByRole('button', { name: 'Agregar al carrito' }));

    expect(
      screen.getByText('Agregaste 2 bolsas de Pink Bourbon. Llegaste al máximo de 5 por café.'),
    ).toBeInTheDocument();
  });

  it("then the button says 'Ya tienes el máximo en el carrito'", () => {
    const geisha = { ...GEISHA, stock: 5 };
    render(page({ product: geisha, inCart: 5 }));

    const button = screen.getByRole('button', { name: 'Ya tienes el máximo en el carrito' });
    expect(button).toBeDisabled();
  });

  it("'Pagar con tarjeta de crédito' calls onBuyNow with the quantity", async () => {
    const user = userEvent.setup();
    const onBuyNow = jest.fn();
    render(page({ onBuyNow }));

    await user.click(add());
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    expect(onBuyNow).toHaveBeenCalledWith(2);
  });

  it('shows the per-coffee limit at 5 bags', async () => {
    const user = userEvent.setup();
    const pink = { ...PINK_BOURBON, stock: 24 };
    const { rerender } = render(page({ product: pink }));
    expect(screen.queryByText(/por café/)).not.toBeInTheDocument();

    for (let i = 0; i < 4; i += 1) await user.click(add());
    expect(screen.getByText('Máximo 5 bolsas por café.')).toHaveAttribute('aria-live', 'polite');

    rerender(page({ product: pink, inCart: 2 }));
    expect(
      screen.getByText('Tienes 2 en el carrito: puedes agregar 3 más. Máximo 5 por café.'),
    ).toBeInTheDocument();

    rerender(page({ product: pink, inCart: 5 }));
    expect(screen.getByText('Ya tienes 5 en el carrito, el máximo por café.')).toBeInTheDocument();
  });

  it('leaves the limit to the stock meter when fewer than 5 are left', async () => {
    const user = userEvent.setup();
    render(page({ product: { ...GEISHA, stock: 4 } }));

    await user.click(add());
    await user.click(add());
    await user.click(add());

    expect(screen.queryByText(/por café/)).not.toBeInTheDocument();
  });

  it("sold out says 'Lote agotado'", () => {
    render(page({ product: { ...GEISHA, stock: 0 } }));

    expect(screen.getByRole('button', { name: 'Lote agotado' })).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Cantidad de bolsas' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar al carrito' })).toBeDisabled();
  });

  it("a pending payment says 'Tienes un pago en proceso' and disables it", () => {
    render(page({ paymentPending: true }));

    expect(screen.getByRole('button', { name: 'Tienes un pago en proceso' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Pagar con tarjeta de crédito' })).not.toBeInTheDocument();
  });

  it('keeps the chosen quantity inside the stock when it drops', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page({ product: { ...GEISHA, stock: 5 } }));

    await user.click(add());
    await user.click(add());
    await user.click(add());
    expect(screen.getByRole('status')).toHaveTextContent('4');

    rerender(page({ product: { ...GEISHA, stock: 2 } }));
    expect(screen.getByRole('status')).toHaveTextContent('2');
  });

  it('previews what the add button would put in the cart while hovering it', async () => {
    const user = userEvent.setup();
    render(page());

    await user.click(add());
    await user.hover(screen.getByRole('button', { name: 'Agregar al carrito' }));

    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '3 de 50 bolsas disponibles');
    expect(document.querySelector('.next')).toHaveStyle({ width: '66.66666666666666%' });
  });

  it('shows the notice only when the last purchase includes this coffee', async () => {
    const user = userEvent.setup();
    const onViewPurchase = jest.fn();
    const onDismissNotice = jest.fn();
    const { rerender } = render(
      page({
        lastPurchase: { items: [{ productId: GEISHA.id, quantity: 1 }] },
        onViewPurchase,
        onDismissNotice,
      }),
    );

    expect(screen.getByText(/Compraste 1 bolsa de Geisha/).closest('p')).toHaveTextContent(
      'Compraste 1 bolsa de Geisha. Ya estamos preparando tu envío.',
    );
    await user.click(screen.getByRole('button', { name: 'Ver pedido' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(onViewPurchase).toHaveBeenCalledTimes(1);
    expect(onDismissNotice).toHaveBeenCalledTimes(1);

    rerender(page({ lastPurchase: { items: [{ productId: SIDRA.id, quantity: 1 }] } }));
    expect(screen.queryByText(/Compraste/)).not.toBeInTheDocument();
  });

  it('goes back to the catalog and opens other lots', async () => {
    const user = userEvent.setup();
    const onBack = jest.fn();
    const onOpenProduct = jest.fn();
    render(page({ onBack, onOpenProduct }));

    await user.click(
      within(screen.getByRole('navigation', { name: 'Ruta de navegación' })).getByRole('button', {
        name: 'Cafés',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Sidra' }));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onOpenProduct).toHaveBeenCalledWith('sidra-antioquia');
  });

  it('hides the other lots section when there are none', () => {
    render(page({ otherProducts: [] }));

    expect(screen.queryByRole('heading', { name: 'Otros lotes' })).not.toBeInTheDocument();
  });
});

import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { CatalogPage } from '../../../src/ui/catalog/CatalogPage';
import { CATURRA_NATURAL, GEISHA, PINK_BOURBON, SIDRA, makeProduct } from '../../support/product-fixtures';
import { photoVariant } from '../../../src/ui/kit/photo-variant';

const HONEY = makeProduct({
  id: 'castillo-honey-tolima',
  name: 'Castillo Honey',
  region: 'Tolima',
  process: 'Honey',
  stock: 12,
  priceInCents: 7_200_000,
});

const PRODUCTS = [PINK_BOURBON, GEISHA, CATURRA_NATURAL, SIDRA, HONEY];

const noop = () => undefined;

type Props = Parameters<typeof CatalogPage>[0];

function page(props: Partial<Props> = {}) {
  return (
    <MemoryRouter>
      <CatalogPage
        products={PRODUCTS}
        cartLines={[]}
        lastPurchase={null}
        onOpenProduct={noop}
        onOpenCart={noop}
        onOpenOrder={noop}
        onQuickAdd={noop}
        onDismissNotice={noop}
        loadError={false}
        onRetry={noop}
        paymentPending={false}
        {...props}
      />
    </MemoryRouter>
  );
}

const cardNames = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

describe('CatalogPage', () => {
  it('lists every coffee with its count', () => {
    render(page());

    expect(cardNames()).toEqual(['Pink Bourbon', 'Geisha', 'Caturra Natural', 'Sidra', 'Castillo Honey']);
    expect(screen.getByRole('heading', { level: 2, name: /Nuestros cafés/ })).toHaveTextContent('5');
  });

  it('the Honey chip shows only Castillo Honey', async () => {
    const user = userEvent.setup();
    render(page());

    await user.click(screen.getByRole('button', { name: 'Honey' }));

    expect(cardNames()).toEqual(['Castillo Honey']);
    expect(screen.getByRole('button', { name: 'Honey' })).toHaveAttribute('aria-pressed', 'true');
  });

  it("'Menor precio' orders by price", async () => {
    const user = userEvent.setup();
    render(page());

    await user.selectOptions(screen.getByLabelText('Ordenar por'), 'Menor precio');

    expect(cardNames()).toEqual(['Caturra Natural', 'Pink Bourbon', 'Castillo Honey', 'Sidra', 'Geisha']);
  });

  it('orders by highest price and by most available', async () => {
    const user = userEvent.setup();
    render(page());

    await user.selectOptions(screen.getByLabelText('Ordenar por'), 'Mayor precio');
    expect(cardNames()[0]).toBe('Geisha');

    await user.selectOptions(screen.getByLabelText('Ordenar por'), 'Más disponibles');
    expect(cardNames()[0]).toBe('Pink Bourbon');
  });

  it("'Ocultar agotados' hides Caturra Natural", async () => {
    const user = userEvent.setup();
    render(page());
    expect(cardNames()).toContain('Caturra Natural');

    await user.click(screen.getByRole('checkbox', { name: 'Ocultar agotados' }));

    expect(cardNames()).not.toContain('Caturra Natural');
  });

  it("an empty filter offers 'Ver todos los cafés'", async () => {
    const user = userEvent.setup();
    render(page({ products: [CATURRA_NATURAL] }));

    await user.click(screen.getByRole('checkbox', { name: 'Ocultar agotados' }));
    expect(screen.getByText('No hay cafés con ese filtro.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver todos los cafés' }));
    expect(cardNames()).toEqual(['Caturra Natural']);
    expect(screen.getByRole('checkbox', { name: 'Ocultar agotados' })).not.toBeChecked();
  });

  it('features Geisha while it has stock', () => {
    const { rerender } = render(page());

    const featured = screen.getByRole('article', { name: 'Geisha, Nariño' });
    expect(within(featured).getByText('Edición limitada')).toBeInTheDocument();
    expect(within(featured).getByText('Quedan 3 de 50 bolsas del lote 01.')).toBeInTheDocument();

    rerender(page({ products: [PINK_BOURBON, { ...GEISHA, stock: 0 }] }));
    expect(screen.queryByText('Edición limitada')).not.toBeInTheDocument();
  });

  it('shows the photo of the featured coffee', () => {
    render(page());

    const featured = screen.getByRole('article', { name: 'Geisha, Nariño' });
    expect(featured.querySelector('image')).toHaveAttribute('href', photoVariant(GEISHA.image, 640));
  });

  it('opens the featured lot', async () => {
    const user = userEvent.setup();
    const onOpenProduct = jest.fn();
    render(page({ onOpenProduct }));

    await user.click(screen.getByRole('button', { name: 'Ver el lote' }));

    expect(onOpenProduct).toHaveBeenCalledWith('geisha-narino');
  });

  it("a load error shows 'No pudimos cargar los cafés.', 'Tu carrito sigue guardado.' and Reintentar", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    render(
      page({
        products: null,
        loadError: true,
        cartLines: [{ productId: 'geisha-narino', quantity: 1 }],
        onRetry,
      }),
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No pudimos cargar los cafés.');
    expect(alert).toHaveTextContent('Tu carrito sigue guardado.');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('does not mention a saved cart when it is empty', () => {
    render(page({ products: null, loadError: true }));

    expect(screen.getByRole('alert')).not.toHaveTextContent('Tu carrito sigue guardado.');
  });

  it('shows placeholders while the catalog loads', () => {
    render(page({ products: null }));

    expect(screen.getByText('Cargando los cafés')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("the purchase notice says 'Compraste 2 bolsas de Pink Bourbon. Ya estamos preparando tu envío.' with Ver pedido", async () => {
    const user = userEvent.setup();
    const onViewPurchase = jest.fn();
    const onDismissNotice = jest.fn();
    render(
      page({
        lastPurchase: { items: [{ productId: PINK_BOURBON.id, quantity: 2 }] },
        onViewPurchase,
        onDismissNotice,
      }),
    );

    const notice = screen.getByText(/Compraste 2 bolsas de Pink Bourbon\./).closest('p');
    expect(notice).toHaveTextContent('Compraste 2 bolsas de Pink Bourbon. Ya estamos preparando tu envío.');

    await user.click(screen.getByRole('button', { name: 'Ver pedido' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(onViewPurchase).toHaveBeenCalledTimes(1);
    expect(onDismissNotice).toHaveBeenCalledTimes(1);
  });

  it('words a purchase of several coffees by count', () => {
    render(
      page({
        lastPurchase: {
          items: [
            { productId: PINK_BOURBON.id, quantity: 1 },
            { productId: GEISHA.id, quantity: 1 },
          ],
        },
      }),
    );

    expect(screen.getByText(/Compraste 2 bolsas de 2 cafés\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();
  });

  it("quick add toasts 'Agregaste 1 bolsa de Geisha.'", async () => {
    const user = userEvent.setup();
    const onQuickAdd = jest.fn();
    render(page({ onQuickAdd }));

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa de Geisha al carrito' }));

    expect(onQuickAdd).toHaveBeenCalledWith('geisha-narino');
    expect(screen.getByText('Agregaste 1 bolsa de Geisha.')).toBeInTheDocument();
  });

  it('the quick add toast says when the coffee reaches the limit of 5', async () => {
    const user = userEvent.setup();
    render(page({ cartLines: [{ productId: PINK_BOURBON.id, quantity: 4 }] }));

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa de Pink Bourbon al carrito' }));

    expect(
      screen.getByText('Agregaste 1 bolsa de Pink Bourbon. Llegaste al máximo de 5 por café.'),
    ).toBeInTheDocument();
  });

  it('blocks the quick add of a coffee already at the cart limit', () => {
    render(page({ cartLines: [{ productId: 'geisha-narino', quantity: 3 }] }));

    expect(screen.getByRole('button', { name: 'Ya tienes el máximo de Geisha' })).toBeDisabled();
  });

  it('reports the cart count and the pending payment in the header', () => {
    render(
      page({
        cartLines: [
          { productId: 'geisha-narino', quantity: 2 },
          { productId: SIDRA.id, quantity: 1 },
        ],
        paymentPending: true,
      }),
    );

    expect(screen.getByRole('button', { name: 'Abrir el carrito, 3 bolsas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mi pedido/ })).toHaveAttribute(
      'title',
      'Tienes un pago en proceso',
    );
  });

  it('opens Mi pedido and the cart', async () => {
    const user = userEvent.setup();
    const onOpenOrder = jest.fn();
    const onOpenCart = jest.fn();
    render(page({ onOpenOrder, onOpenCart }));

    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Consulta tu pedido' }));
    await user.click(screen.getByRole('button', { name: /^Abrir el carrito/ }));

    expect(onOpenOrder).toHaveBeenCalledTimes(1);
    expect(onOpenCart).toHaveBeenCalledTimes(1);
  });

  it('states the delivery fee in the footer from cents', () => {
    render(page());

    expect(screen.getByText(/\$\s*9\.000 por pedido/)).toBeInTheDocument();
  });
});

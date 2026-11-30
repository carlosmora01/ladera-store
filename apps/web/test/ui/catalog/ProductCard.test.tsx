import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ProductCard, listNotes, stockLabel } from '../../../src/ui/catalog/ProductCard';
import { GEISHA, makeProduct } from '../../support/product-fixtures';
import { money } from '../../support/money-text';
import { photoVariant } from '../../../src/ui/kit/photo-variant';

const noop = () => undefined;

const card = (props: Partial<Parameters<typeof ProductCard>[0]> = {}) => (
  <ProductCard product={makeProduct({ name: 'Pink Bourbon', stock: 24 })} onOpen={noop} {...props} />
);

describe('ProductCard', () => {
  it("badges 'Agotado' and offers no quick add when sold out", () => {
    render(card({ product: makeProduct({ stock: 0 }), onQuickAdd: noop }));

    expect(screen.getAllByText('Agotado')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Agregar una bolsa/ })).not.toBeInTheDocument();
  });

  it("badges 'Últimas 3' when 3 are left", () => {
    render(card({ product: makeProduct({ stock: 3 }) }));

    expect(screen.getByText('Últimas 3')).toBeInTheDocument();
  });

  it("words the last bag as 'Queda 1' in the label and 'Última bolsa' in the badge", () => {
    render(card({ product: makeProduct({ stock: 1 }) }));

    expect(stockLabel(1)).toEqual({ text: 'Queda 1', tone: 'low' });
    expect(screen.getByText('Última bolsa')).toBeInTheDocument();
  });

  it("badges 'Nuevo lote' for a new lot with stock", () => {
    render(card({ product: makeProduct({ stock: 24, isNewLot: true }) }));

    expect(screen.getByText('Nuevo lote')).toBeInTheDocument();
  });

  it('shows how many are left only when there is plenty', () => {
    const { rerender } = render(card());
    expect(screen.getByText('Quedan 24')).toBeInTheDocument();

    rerender(card({ product: makeProduct({ stock: 3 }) }));
    expect(screen.queryByText(/^Quedan/)).not.toBeInTheDocument();
  });

  it('draws the price from cents and the origin line', () => {
    render(card({ product: GEISHA }));

    expect(screen.getByText(money('96.000'))).toBeInTheDocument();
    expect(screen.getByText('Nariño, lavado')).toBeInTheDocument();
  });

  it('opens the product from its name', async () => {
    const user = userEvent.setup();
    const onOpen = jest.fn();
    render(card({ onOpen }));

    await user.click(screen.getByRole('button', { name: 'Pink Bourbon' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('quick adds one bag', async () => {
    const user = userEvent.setup();
    const onQuickAdd = jest.fn();
    render(card({ onQuickAdd }));

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa de Pink Bourbon al carrito' }));

    expect(onQuickAdd).toHaveBeenCalledTimes(1);
  });

  it("the quick add says 'Ya tienes el máximo de …' when it cannot add", () => {
    render(card({ onQuickAdd: noop, canAdd: false }));

    const button = screen.getByRole('button', { name: 'Ya tienes el máximo de Pink Bourbon' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'Ya tienes el máximo en el carrito');
  });

  it('has no quick add without a handler', () => {
    render(card());

    expect(screen.queryByRole('button', { name: /Agregar una bolsa/ })).not.toBeInTheDocument();
  });

  it('shows the photo of the coffee', () => {
    const { container } = render(card({ product: GEISHA }));

    expect(container.querySelector('image')).toHaveAttribute('href', photoVariant(GEISHA.image, 640));
  });

  it('animates the stamp only after a purchase', () => {
    const { container, rerender } = render(card());
    expect(container.querySelector('.stampAnimated')).toBeNull();

    rerender(card({ justBought: true }));
    expect(container.querySelector('.stampAnimated')).not.toBeNull();
  });
});

describe('listNotes', () => {
  it('joins the notes in a sentence', () => {
    expect(listNotes(['Frambuesa', 'Panela', 'Jazmín'])).toBe('Frambuesa, panela y jazmín');
    expect(listNotes(['Panela', 'Jazmín'])).toBe('Panela y jazmín');
    expect(listNotes(['Panela'])).toBe('Panela');
    expect(listNotes([])).toBe('');
  });
});

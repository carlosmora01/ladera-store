import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { StockMeter } from '../../../src/ui/kit/StockMeter';

const meter = (props: Partial<Parameters<typeof StockMeter>[0]> = {}) => (
  <StockMeter stock={8} lotSize={24} lot="07" {...props} />
);

describe('StockMeter', () => {
  it("says 'Últimas 3 bolsas' when 5 or fewer are left", () => {
    const { container } = render(meter({ stock: 3 }));

    expect(screen.getByText('Últimas 3 bolsas')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass('low');
  });

  it("says 'Queda 1 bolsa' for the last bag", () => {
    render(meter({ stock: 1 }));

    expect(screen.getByText('Queda 1 bolsa')).toBeInTheDocument();
  });

  it("says 'Lote agotado' with no stock", () => {
    const { container } = render(meter({ stock: 0 }));

    expect(screen.getByText('Lote agotado')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass('out');
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '0');
  });

  it('says how many are left with a healthy stock', () => {
    const { container } = render(meter({ stock: 12 }));

    expect(screen.getByText('Quedan 12 bolsas')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass('ok');
  });

  it("legends '2 en tu carrito' and describes it for assistive technology", () => {
    render(meter({ inCart: 2 }));

    expect(screen.getByText('2 en tu carrito')).toBeInTheDocument();
    const track = screen.getByRole('meter', { name: 'Bolsas disponibles del lote 07' });
    expect(track).toHaveAttribute('aria-valuemin', '0');
    expect(track).toHaveAttribute('aria-valuemax', '24');
    expect(track).toHaveAttribute('aria-valuenow', '8');
    expect(track).toHaveAttribute('aria-valuetext', '8 de 24 bolsas disponibles, 2 en tu carrito');
  });

  it('has no cart legend when nothing is in the cart', () => {
    render(meter());

    expect(screen.queryByText(/en tu carrito/)).not.toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '8 de 24 bolsas disponibles');
  });

  it('words the legend when the cart holds the whole stock', () => {
    const { rerender } = render(meter({ stock: 1, inCart: 1 }));
    expect(screen.getByText('Está en tu carrito')).toBeInTheDocument();

    rerender(meter({ stock: 3, inCart: 3 }));
    expect(screen.getByText('Las 3 en tu carrito')).toBeInTheDocument();
  });

  it('never counts more bags in the cart than there are in stock', () => {
    render(meter({ stock: 3, inCart: 9 }));

    expect(screen.getByText('Las 3 en tu carrito')).toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      '3 de 24 bolsas disponibles, 3 en tu carrito',
    );
  });

  it("says 'Se vendió todo el lote' only when the lot sold out", () => {
    const { rerender } = render(meter({ stock: 0 }));
    expect(screen.getByText('Se vendió todo el lote')).toBeInTheDocument();

    rerender(meter({ stock: 8 }));
    expect(screen.queryByText('Se vendió todo el lote')).not.toBeInTheDocument();
    expect(screen.getByText('16 vendidas')).toBeInTheDocument();
    expect(screen.getByText('Lote 07 de 24 bolsas')).toBeInTheDocument();
  });

  it('sizes the fill, the preview and the part in the cart as shares of the lot', () => {
    const { container } = render(meter({ stock: 8, lotSize: 16, inCart: 2, preview: 2 }));

    expect(container.querySelector('.fill')).toHaveStyle({ width: '50%' });
    expect(container.querySelector('.next')).toHaveStyle({ width: '25%', right: '25%' });
    expect(container.querySelector('.mine')).toHaveStyle({ width: '25%', minWidth: '12px' });
  });

  it('limits the preview to what the cart can still take', () => {
    const { container } = render(meter({ stock: 4, inCart: 3, preview: 5 }));

    expect(container.querySelector('.next')).toHaveStyle({ width: '25%' });
  });

  it('draws nothing in the cart share and no width for an empty lot', () => {
    const { container } = render(meter({ stock: 0, lotSize: 0 }));

    expect(container.querySelector('.fill')).toHaveStyle({ width: '0%' });
    expect(container.querySelector('.mine')).toHaveStyle({ width: '0%' });
    expect(container.querySelector('.mine')).not.toHaveStyle({ minWidth: '12px' });
  });
});

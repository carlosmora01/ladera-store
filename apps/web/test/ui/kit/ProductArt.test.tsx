import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { PouchThumb, ProductArt } from '../../../src/ui/kit/ProductArt';

type ArtProps = Parameters<typeof ProductArt>[0];

const art = (props: Partial<ArtProps> = {}) => (
  <ProductArt
    name="Castillo Honey"
    region="Tolima, 1.700 m"
    lot="11"
    stock={12}
    lotSize={24}
    color="#f0b23a"
    colorDeep="#c98a17"
    {...props}
  />
);

describe('ProductArt', () => {
  it('renders the name and lot', () => {
    render(art());

    expect(screen.getByRole('img', { name: 'Bolsa de café Castillo Honey, lote 11' })).toBeInTheDocument();
    expect(screen.getByText('Castillo')).toBeInTheDocument();
    expect(screen.getByText('Honey')).toBeInTheDocument();
    expect(screen.getByText('Tolima, 1.700 m')).toBeInTheDocument();
    expect(screen.getByText('340 g en grano')).toBeInTheDocument();
    expect(screen.getByText('Lote 11')).toBeInTheDocument();
    expect(screen.getByText('12/24')).toBeInTheDocument();
  });

  it('puts a one-word name on a single line', () => {
    render(art({ name: 'Geisha' }));

    expect(screen.getAllByText('Geisha')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Bolsa de café Geisha, lote 11' })).toBeInTheDocument();
  });

  it("stamps 'Agotado' instead of the count when the lot sold out", () => {
    render(art({ stock: 0 }));

    expect(screen.getByText('Agotado')).toHaveClass('stampSoldOut');
    expect(screen.queryByText('0/24')).not.toBeInTheDocument();
  });

  it('animates the stamp only when asked', () => {
    const { container, rerender } = render(art());
    expect(container.querySelector('.stamp')).not.toHaveClass('stampAnimated');

    rerender(art({ animateStamp: true }));
    expect(container.querySelector('.stamp')).toHaveClass('stampAnimated');
  });

  it('paints the pouch with its two colors', () => {
    const { container } = render(art({ color: '#112233', colorDeep: '#445566' }));

    expect(container.querySelectorAll('[fill="#112233"]')).toHaveLength(1);
    expect(container.querySelectorAll('[fill="#445566"]').length).toBeGreaterThan(0);
  });

  it('gives every illustration its own gradient and shadow ids', () => {
    const { container } = render(
      <>
        {art()}
        {art({ name: 'Geisha' })}
      </>,
    );

    const gradients = Array.from(container.querySelectorAll('linearGradient')).map((node) => node.id);
    const filters = Array.from(container.querySelectorAll('filter')).map((node) => node.id);
    expect(new Set(gradients).size).toBe(2);
    expect(new Set(filters).size).toBe(2);
    expect(container.querySelector(`path[fill="url(#${gradients[0]})"]`)).not.toBeNull();
  });
});

describe('PouchThumb', () => {
  it('is a decorative miniature with the pouch colors', () => {
    const { container } = render(<PouchThumb color="#112233" colorDeep="#445566" />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('thumb');
    expect(container.querySelector('[fill="#112233"]')).not.toBeNull();
    expect(container.querySelectorAll('[fill="#445566"]').length).toBeGreaterThan(0);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

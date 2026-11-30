import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CartButton } from '../../../src/ui/kit/CartButton';

describe('CartButton', () => {
  it("labels 'Abrir el carrito, 1 bolsa' in the singular", () => {
    render(<CartButton count={1} onClick={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' })).toBeInTheDocument();
  });

  it("labels 'Abrir el carrito, 3 bolsas' in the plural", () => {
    render(<CartButton count={3} onClick={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Abrir el carrito, 3 bolsas' })).toBeInTheDocument();
  });

  it('shows the count in a badge', () => {
    render(<CartButton count={3} onClick={() => undefined} />);

    expect(screen.getByText('3')).toHaveClass('badge');
  });

  it('has no badge at 0', () => {
    const { container } = render(<CartButton count={0} onClick={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Abrir el carrito, 0 bolsas' })).toBeInTheDocument();
    expect(container.querySelector('.badge')).toBeNull();
  });

  it('calls onClick', async () => {
    const user = userEvent.setup();
    const onClick = jest.fn();
    render(<CartButton count={2} onClick={onClick} />);

    await user.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

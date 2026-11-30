import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { QuantityStepper } from '../../../src/ui/kit/QuantityStepper';

const remove = () => screen.getByRole('button', { name: 'Quitar una bolsa' });
const add = () => screen.getByRole('button', { name: 'Agregar una bolsa' });

describe('QuantityStepper', () => {
  it('does not go below 1 or above max', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    const { rerender } = render(<QuantityStepper value={1} max={3} onChange={onChange} />);

    expect(remove()).toBeDisabled();
    await user.click(remove());
    expect(onChange).not.toHaveBeenCalled();

    rerender(<QuantityStepper value={3} max={3} onChange={onChange} />);
    expect(add()).toBeDisabled();
    await user.click(add());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves one bag at a time inside the range', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<QuantityStepper value={2} max={5} onChange={onChange} />);

    await user.click(add());
    await user.click(remove());

    expect(onChange).toHaveBeenNthCalledWith(1, 3);
    expect(onChange).toHaveBeenNthCalledWith(2, 1);
  });

  it('disabled disables both buttons', () => {
    render(<QuantityStepper value={2} max={5} onChange={() => undefined} disabled />);

    expect(remove()).toBeDisabled();
    expect(add()).toBeDisabled();
  });

  it('shows the value and a default or custom group label', () => {
    const { rerender } = render(<QuantityStepper value={4} max={5} onChange={() => undefined} />);

    expect(screen.getByRole('group', { name: 'Cantidad de bolsas' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('4');

    rerender(<QuantityStepper value={4} max={5} onChange={() => undefined} label="Cantidad de Geisha" />);
    expect(screen.getByRole('group', { name: 'Cantidad de Geisha' })).toBeInTheDocument();
  });
});

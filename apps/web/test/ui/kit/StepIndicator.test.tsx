import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { StepIndicator } from '../../../src/ui/kit/StepIndicator';

describe('StepIndicator', () => {
  it("labels 'Paso 2 de 4' and marks the current step", () => {
    render(<StepIndicator current={2} />);

    expect(screen.getByRole('list', { name: 'Paso 2 de 4' })).toBeInTheDocument();

    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Tarjeta', 'Entrega', 'Resumen', 'Pago']);
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([null, 'step', null, null]);
    expect(items[0]).toHaveClass('done');
    expect(items[1]).toHaveClass('current');
    expect(items[2]).not.toHaveClass('done');
    expect(items[2]).not.toHaveClass('current');
  });

  it('uses the dark tone only when asked', () => {
    const { rerender } = render(<StepIndicator current={1} />);
    expect(screen.getByRole('list')).not.toHaveClass('dark');

    rerender(<StepIndicator current={1} tone="dark" />);
    expect(screen.getByRole('list')).toHaveClass('dark');
  });
});

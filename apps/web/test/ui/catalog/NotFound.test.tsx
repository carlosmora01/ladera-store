import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { NotFound } from '../../../src/ui/catalog/NotFound';

describe('NotFound', () => {
  it('shows the title and runs the action', async () => {
    const user = userEvent.setup();
    const onAction = jest.fn();
    render(<NotFound title="Ese café no existe" actionLabel="Ver los cafés" onAction={onAction} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Ese café no existe' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver los cafés' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

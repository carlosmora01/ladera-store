import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CrashScreen } from '../../../src/ui/catalog/CrashScreen';

describe('CrashScreen', () => {
  it("says 'Algo salió mal' and reloads on request", async () => {
    const user = userEvent.setup();
    const onReload = jest.fn();
    render(<CrashScreen onReload={onReload} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Algo salió mal' })).toBeInTheDocument();
    expect(screen.getByText(/Tu carrito y tus datos siguen guardados/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Recargar la página' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});

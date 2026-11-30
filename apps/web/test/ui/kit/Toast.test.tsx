import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Toast } from '../../../src/ui/kit/Toast';

// Avanza el reloj falso dentro de act.
function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe('Toast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('calls onDone after durationMs', () => {
    const onDone = jest.fn();
    render(<Toast message="Agregaste una bolsa" onDone={onDone} durationMs={2500} />);

    advance(2499);
    expect(onDone).not.toHaveBeenCalled();

    advance(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('lasts 4 seconds by default', () => {
    const onDone = jest.fn();
    render(<Toast message="Agregaste una bolsa" onDone={onDone} />);

    advance(3999);
    expect(onDone).not.toHaveBeenCalled();

    advance(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a new onDone does not restart the timer and the latest one is the one called', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = render(<Toast message="Hola" onDone={first} durationMs={1000} />);

    advance(600);
    rerender(<Toast message="Hola" onDone={second} durationMs={1000} />);
    advance(400);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does not call onDone after it unmounts', () => {
    const onDone = jest.fn();
    const { unmount } = render(<Toast message="Hola" onDone={onDone} durationMs={1000} />);

    unmount();
    advance(2000);

    expect(onDone).not.toHaveBeenCalled();
  });

  it('announces the message as a status', () => {
    render(<Toast message="Agregaste una bolsa" onDone={() => undefined} />);

    expect(screen.getByRole('status')).toHaveTextContent('Agregaste una bolsa');
  });

  it('the action button calls onAction', async () => {
    const user = userEvent.setup({
      advanceTimers: (ms) => {
        jest.advanceTimersByTime(ms);
      },
    });
    const onAction = jest.fn();
    render(
      <Toast
        message="Agregaste una bolsa"
        actionLabel="Ver carrito"
        onAction={onAction}
        onDone={() => undefined}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Ver carrito' }));

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('has no button without an action', () => {
    render(<Toast message="Agregaste una bolsa" actionLabel="Ver carrito" onDone={() => undefined} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

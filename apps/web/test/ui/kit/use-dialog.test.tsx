import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import userEvent from '@testing-library/user-event';

import { useDialog } from '../../../src/ui/kit/use-dialog';

function Dialog({ onEscape }: { onEscape?: () => void }) {
  const ref = useDialog<HTMLDivElement>(onEscape);
  return (
    <div ref={ref} role="dialog" aria-label="Prueba">
      <h2 tabIndex={-1} data-autofocus>
        Título
      </h2>
      <button type="button">Uno</button>
      <button type="button">Dos</button>
    </div>
  );
}

function Page({ open, onEscape }: { open: boolean; onEscape?: () => void }) {
  return (
    <>
      <button type="button">Abrir</button>
      {open && <Dialog onEscape={onEscape} />}
      <button type="button">Fuera</button>
    </>
  );
}

/** Como la página que queda `inert` al abrir el diálogo: el navegador le quita el foco antes de los efectos. */
function BlursOnOpen({ open }: { open: boolean }) {
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [open]);
  return null;
}

function EmptyDialog() {
  const ref = useDialog<HTMLDivElement>();
  return (
    <div ref={ref} role="dialog" aria-label="Vacío">
      <p>Sin controles</p>
    </div>
  );
}

afterEach(() => {
  document.body.style.overflow = '';
});

describe('useDialog', () => {
  it('Escape calls onEscape', async () => {
    const user = userEvent.setup();
    const onEscape = jest.fn();
    render(<Page open onEscape={onEscape} />);

    await user.keyboard('{Escape}');

    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('calls the latest onEscape after a re-render', async () => {
    const user = userEvent.setup();
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = render(<Page open onEscape={first} />);

    rerender(<Page open onEscape={second} />);
    await user.keyboard('{Escape}');

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape when there is no onEscape', async () => {
    const user = userEvent.setup();
    render(<Page open />);

    await user.keyboard('{Escape}');

    expect(screen.getByRole('dialog', { name: 'Prueba' })).toBeInTheDocument();
  });

  it('puts the focus on the data-autofocus element when it opens', () => {
    render(<Page open />);

    expect(screen.getByRole('heading', { name: 'Título' })).toHaveFocus();
  });

  it('Tab stays inside', async () => {
    const user = userEvent.setup();
    render(<Page open />);

    screen.getByRole('button', { name: 'Dos' }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus();

    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Fuera' })).not.toHaveFocus();
  });

  it('lets Tab move normally between the first and the last control', async () => {
    const user = userEvent.setup();
    render(<Page open />);

    screen.getByRole('button', { name: 'Uno' }).focus();
    await user.tab();

    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus();
  });

  it('does nothing on Tab when the dialog has no focusable controls', async () => {
    const user = userEvent.setup();
    render(<EmptyDialog />);

    await user.tab();

    expect(screen.getByRole('dialog', { name: 'Vacío' })).toBeInTheDocument();
  });

  it('restores body overflow and focus on unmount', () => {
    document.body.style.overflow = 'scroll';
    const { rerender } = render(<Page open={false} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();

    rerender(<Page open />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(opener).not.toHaveFocus();

    rerender(<Page open={false} />);
    expect(document.body.style.overflow).toBe('scroll');
    expect(opener).toHaveFocus();
  });

  it('gives the focus back to the opener even when the page lost it as the dialog opened', () => {
    const page = (open: boolean) => (
      <>
        <button type="button">Abrir</button>
        <BlursOnOpen open={open} />
        {open && <Dialog />}
      </>
    );
    const { rerender } = render(page(false));
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();

    rerender(page(true));
    rerender(page(false));

    expect(opener).toHaveFocus();
  });

  it('stops listening to the keyboard after it unmounts', async () => {
    const user = userEvent.setup();
    const onEscape = jest.fn();
    const { rerender } = render(<Page open onEscape={onEscape} />);

    rerender(<Page open={false} onEscape={onEscape} />);
    await user.keyboard('{Escape}');

    expect(onEscape).not.toHaveBeenCalled();
  });
});

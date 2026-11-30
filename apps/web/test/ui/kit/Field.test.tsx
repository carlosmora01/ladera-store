import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { Field, fieldAdornmentClass, fieldInputClass, fieldPrefixClass } from '../../../src/ui/kit/Field';

describe('Field', () => {
  it('links the error with aria-describedby and aria-invalid', () => {
    render(
      <Field id="email" label="Correo" error="Escribe un correo válido.">
        <input
          id="email"
          className={fieldInputClass}
          placeholder=" "
          aria-invalid="true"
          aria-describedby="email-msg"
        />
      </Field>,
    );

    const input = screen.getByLabelText('Correo');
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('Escribe un correo válido.');
    expect(screen.getByText('Escribe un correo válido.')).toHaveAttribute('id', 'email-msg');
  });

  it('shows the hint when there is no error', () => {
    render(
      <Field id="phone" label="Celular" hint="Diez dígitos, sin espacios.">
        <input id="phone" className={fieldInputClass} placeholder=" " aria-describedby="phone-msg" />
      </Field>,
    );

    expect(screen.getByLabelText('Celular')).toHaveAccessibleDescription('Diez dígitos, sin espacios.');
  });

  it('the error replaces the hint', () => {
    render(
      <Field id="phone" label="Celular" hint="Diez dígitos, sin espacios." error="Revisa el celular.">
        <input id="phone" className={fieldInputClass} placeholder=" " aria-describedby="phone-msg" />
      </Field>,
    );

    expect(screen.queryByText('Diez dígitos, sin espacios.')).not.toBeInTheDocument();
    expect(screen.getByText('Revisa el celular.')).toBeInTheDocument();
  });

  it('draws no message without error or hint', () => {
    const { container } = render(
      <Field id="name" label="Nombre">
        <input id="name" className={fieldInputClass} placeholder=" " />
      </Field>,
    );

    expect(container.querySelector('p')).toBeNull();
  });

  it('keeps the label above for selects with float always', () => {
    render(
      <Field id="state" label="Departamento" float="always">
        <select id="state" className={fieldInputClass}>
          <option value="">Elige uno</option>
        </select>
      </Field>,
    );

    expect(screen.getByText('Departamento')).toHaveClass('floated');
  });

  it('floats the label only when the control says so by default, and keeps the extra class', () => {
    render(
      <Field id="name" label="Nombre" className="wide">
        <input id="name" className={fieldInputClass} placeholder=" " />
      </Field>,
    );

    expect(screen.getByText('Nombre')).not.toHaveClass('floated');
    expect(screen.getByLabelText('Nombre').closest('.field')).toHaveClass('wide');
  });

  it('exposes the classes for the control, the adornment and the prefix', () => {
    expect(fieldInputClass).toBe('input');
    expect(fieldAdornmentClass).toBe('adornment');
    expect(fieldPrefixClass).toBe('prefix');
  });
});

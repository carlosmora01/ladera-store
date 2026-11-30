import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import type { LegalTerms } from '../../../src/domain/checkout';

import {
  DELIVERY,
  LEGAL,
  SUMMARY,
  continueButton,
  field,
  modal,
  setup,
  type User,
} from '../../support/checkout-modal';

jest.setTimeout(20_000);

describe('CheckoutModal, delivery step', () => {
  const toDelivery = async (user: User) => {
    await user.click(continueButton('Continuar a la entrega'));
  };

  it('requires both consents', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(modal({ savedCard: SUMMARY, initialDelivery: DELIVERY, onSubmit }));
    await toDelivery(user);

    await user.click(continueButton('Continuar al resumen'));

    expect(screen.getByText('Acepta el reglamento para continuar.')).toBeInTheDocument();
    expect(screen.getByText('Autoriza el tratamiento de datos para continuar.')).toBeInTheDocument();
    expect(document.getElementById('terms-policy')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: /Acepto el reglamento de uso/ }));
    expect(screen.queryByText('Acepta el reglamento para continuar.')).not.toBeInTheDocument();
    expect(screen.getByText('Autoriza el tratamiento de datos para continuar.')).toBeInTheDocument();
  });

  it('links each contract to its permalink with target _blank and rel noopener noreferrer', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);

    const policy = screen.getByRole('link', { name: /reglamento de uso/ });
    const data = screen.getByRole('link', { name: /tratamiento de mis datos personales/ });

    expect(policy).toHaveAttribute('href', 'https://example.com/policy.pdf');
    expect(data).toHaveAttribute('href', 'https://example.com/data.pdf');
    for (const link of [policy, data]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('shows the contract names as plain text while they load', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY, legal: null }));
    await toDelivery(user);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('reglamento de uso')).toBeInTheDocument();
  });

  it('shows a contract as plain text when its link is not https', async () => {
    const user = setup();
    const legal: LegalTerms = {
      ...LEGAL,
      endUserPolicy: { ...LEGAL.endUserPolicy, permalink: 'javascript:alert(1)' },
    };
    render(modal({ savedCard: SUMMARY, legal }));
    await toDelivery(user);

    expect(screen.queryByRole('link', { name: /reglamento de uso/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /tratamiento de mis datos personales/ })).toBeInTheDocument();
  });

  it('Medellín fills Antioquia', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);

    await user.type(field('Ciudad'), 'Medellín');

    expect(field('Departamento')).toHaveValue('Antioquia');
  });

  it('completes the city spelling and the department from a city typed without accents', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);

    await user.type(field('Ciudad'), 'bogota');
    await user.tab();

    expect(field('Ciudad')).toHaveValue('Bogotá');
    expect(field('Departamento')).toHaveValue('Bogotá D. C.');
  });

  it('formats the phone with spaces while typing', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);

    await user.type(field('Celular'), '3001234567');

    expect(field('Celular')).toHaveValue('300 123 4567');
  });

  it('Olvidarlos empties the form and calls onForgetDelivery', async () => {
    const user = setup();
    const onForgetDelivery = jest.fn();
    render(modal({ savedCard: SUMMARY, initialDelivery: DELIVERY, initialRemember: true, onForgetDelivery }));
    await toDelivery(user);
    expect(screen.getByText(/Usamos los datos que guardaste en este dispositivo\./)).toBeInTheDocument();
    expect(field('Nombre y apellido')).toHaveValue('Ana Gómez');

    await user.click(screen.getByRole('button', { name: 'Olvidarlos' }));

    expect(onForgetDelivery).toHaveBeenCalledTimes(1);
    expect(field('Nombre y apellido')).toHaveValue('');
    expect(field('Ciudad')).toHaveValue('');
    expect(field('Departamento')).toHaveValue('');
    expect(field('Recordar mis datos de entrega en este dispositivo')).not.toBeChecked();
    expect(field('Nombre y apellido')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Olvidarlos' })).not.toBeInTheDocument();
  });

  it('submits delivery, card summary, acceptance tokens and remember', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(modal({ savedCard: SUMMARY, initialDelivery: DELIVERY, onSubmit }));
    await toDelivery(user);

    await user.click(field('Recordar mis datos de entrega en este dispositivo'));
    await user.click(screen.getByRole('checkbox', { name: /Acepto el reglamento de uso/ }));
    await user.click(
      screen.getByRole('checkbox', { name: /Autorizo el tratamiento de mis datos personales/ }),
    );
    await user.click(continueButton('Continuar al resumen'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      delivery: DELIVERY,
      card: SUMMARY,
      acceptance: { acceptanceToken: 'fake-end-user-policy', personalAuthToken: 'fake-personal-data-auth' },
      remember: true,
    });
  });

  it('keeps the phone with its spaces in the submitted delivery', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(
      modal({
        savedCard: SUMMARY,
        initialDelivery: { ...DELIVERY, phone: '' },
        initialAccepted: true,
        onSubmit,
      }),
    );
    await toDelivery(user);

    await user.type(field('Celular'), '3001234567');
    await user.click(continueButton('Continuar al resumen'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ delivery: expect.objectContaining({ phone: '300 123 4567' }) }),
    );
  });

  it('while the contracts load, continuing explains it', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(
      modal({ savedCard: SUMMARY, initialDelivery: DELIVERY, initialAccepted: true, legal: null, onSubmit }),
    );
    await toDelivery(user);

    await user.click(continueButton('Continuar al resumen'));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Estamos cargando los contratos de la pasarela. Inténtalo en un momento.',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('offers to retry when the contracts failed to load', async () => {
    const user = setup();
    const onRetryLegal = jest.fn();
    render(
      modal({
        savedCard: SUMMARY,
        initialDelivery: DELIVERY,
        initialAccepted: true,
        legal: null,
        legalError: true,
        onRetryLegal,
      }),
    );
    await toDelivery(user);

    await user.click(continueButton('Continuar al resumen'));
    expect(
      screen.getByText('No pudimos cargar los contratos de la pasarela. Reintenta para continuar.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetryLegal).toHaveBeenCalledTimes(1);
  });

  it('marks every invalid delivery field and focuses the first one', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);

    await user.click(continueButton('Continuar al resumen'));

    expect(screen.getByText('Escribe tu nombre y apellido.')).toBeInTheDocument();
    expect(screen.getByText('Elige un departamento.')).toBeInTheDocument();
    expect(field('Nombre y apellido')).toHaveFocus();
    expect(field('Nombre y apellido')).toBeInvalid();
  });

  it('goes back to the card step', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await toDelivery(user);
    expect(screen.getByText('Verás el total antes de pagar.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a la tarjeta' }));

    expect(screen.getByRole('heading', { name: 'Tarjeta de crédito' })).toBeInTheDocument();
    expect(screen.getByText('Solo verificamos la tarjeta. Aún no se cobra nada.')).toBeInTheDocument();
  });
});

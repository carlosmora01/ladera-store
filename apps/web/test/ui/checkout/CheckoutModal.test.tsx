import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import {
  CARD_NUMBER,
  CVC,
  DELIVERY,
  continueButton,
  field,
  fillCard,
  modal,
  setup,
} from '../../support/checkout-modal';

describe('CheckoutModal, dialog', () => {
  it('Escape calls onClose', async () => {
    const user = setup();
    const onClose = jest.fn();
    render(modal({ onClose }));

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from its close button and from the scrim', async () => {
    const user = setup();
    const onClose = jest.fn();
    const { container } = render(modal({ onClose }));
    const scrim = container.querySelector('.scrim');
    if (!scrim) throw new Error('The scrim is missing');

    await user.click(screen.getByRole('button', { name: 'Cerrar y volver al carrito' }));
    await user.click(scrim);

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('is a modal dialog with the step indicator and the order context', () => {
    render(modal());

    expect(screen.getByRole('dialog', { name: 'Tarjeta de crédito' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('list', { name: 'Paso 1 de 4' })).toBeInTheDocument();
    expect(screen.getByText('Geisha, 1 bolsa')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tarjeta de crédito' })).toHaveFocus();
  });

  it('brings the field that gets the focus fully into view', async () => {
    const user = setup();
    const scrollIntoView = jest.spyOn(Element.prototype, 'scrollIntoView');
    render(modal());

    await user.click(field('CVC'));

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts).toContain(field('CVC'));
    scrollIntoView.mockRestore();
  });

  it('the card number and CVC never reach onSubmit', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(modal({ initialDelivery: DELIVERY, initialAccepted: true, onSubmit }));

    await fillCard(user);
    await user.click(continueButton('Continuar a la entrega'));
    await user.click(await screen.findByRole('button', { name: 'Continuar al resumen' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(onSubmit.mock.calls);
    expect(sent).not.toContain(CARD_NUMBER);
    expect(sent).not.toContain('4242 4242 4242 4242');
    expect(sent).not.toContain(CVC);
    expect(sent).toContain('tok_fake_visa');
  });
});

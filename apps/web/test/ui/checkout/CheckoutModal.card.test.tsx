import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import type { CardForm } from '../../../src/domain/validation';
import { GatewayError } from '../../../src/ports/port.errors';
import type { CardSummary } from '../../../src/domain/checkout';

import {
  CARD_NUMBER,
  CVC,
  DELIVERY,
  SUMMARY,
  continueButton,
  field,
  fillCard,
  modal,
  noop,
  setup,
  tokenizer,
} from '../../support/checkout-modal';

describe('CheckoutModal, card step', () => {
  it('detects Mastercard from 5555 and shows its logo', async () => {
    const user = setup();
    render(modal());
    const logos = (name: string) => screen.queryAllByRole('img', { name, hidden: true });
    expect(logos('Visa')).toHaveLength(1);
    expect(logos('Mastercard')).toHaveLength(1);

    await user.type(field('Número de la tarjeta'), '5555');

    expect(logos('Visa')).toHaveLength(0);
    expect(logos('Mastercard')).toHaveLength(2);
  });

  it('formats the number and the expiry while typing and moves on when each is complete', async () => {
    const user = setup();
    render(modal());

    await user.type(field('Número de la tarjeta'), CARD_NUMBER);
    expect(field('Número de la tarjeta')).toHaveValue('4242 4242 4242 4242');
    expect(field('Vence')).toHaveFocus();

    await user.keyboard('1245');
    expect(field('Vence')).toHaveValue('12/45');
    expect(field('CVC')).toHaveFocus();
  });

  it('flips the preview while the CVC has focus', async () => {
    const user = setup();
    const { container } = render(modal());
    expect(container.querySelector('.flipped')).toBeNull();

    await user.click(field('CVC'));
    expect(container.querySelector('.flipped')).not.toBeNull();

    await user.click(field('Nombre como aparece en la tarjeta'));
    expect(container.querySelector('.flipped')).toBeNull();
  });

  it('an empty submit focuses #cc-number', async () => {
    const user = setup();
    const onTokenize = tokenizer();
    render(modal({ onTokenize }));

    await user.click(continueButton('Continuar a la entrega'));

    expect(document.getElementById('cc-number')).toHaveFocus();
    expect(screen.getByText('Escribe el número de la tarjeta.')).toBeInTheDocument();
    expect(screen.getByText('Revisa los campos marcados en rojo.')).toBeInTheDocument();
    expect(onTokenize).not.toHaveBeenCalled();
  });

  it("tokenizes once, then clears the card fields and shows 'Visa terminada en 4242'", async () => {
    const user = setup();
    const onTokenize = tokenizer();
    render(modal({ onTokenize }));

    await fillCard(user);
    await user.click(continueButton('Continuar a la entrega'));
    expect(await screen.findByRole('heading', { name: 'Datos de entrega' })).toBeInTheDocument();
    expect(onTokenize).toHaveBeenCalledTimes(1);
    expect(onTokenize).toHaveBeenCalledWith(
      expect.objectContaining({ number: '4242 4242 4242 4242', cvc: CVC, holder: 'ANA GOMEZ' }),
    );

    await user.click(screen.getByRole('button', { name: 'Volver a la tarjeta' }));
    expect(screen.getByText('Visa terminada en 4242')).toBeInTheDocument();
    expect(screen.queryByLabelText('Número de la tarjeta')).not.toBeInTheDocument();

    await user.click(continueButton('Continuar a la entrega'));
    expect(await screen.findByRole('heading', { name: 'Datos de entrega' })).toBeInTheDocument();
    expect(onTokenize).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Volver a la tarjeta' }));
    await user.click(screen.getByRole('button', { name: 'Usar otra tarjeta' }));
    expect(field('Número de la tarjeta')).toHaveValue('');
    expect(field('CVC')).toHaveValue('');
  });

  it('goes back to the saved card after choosing another one', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));

    await user.click(screen.getByRole('button', { name: 'Usar otra tarjeta' }));
    expect(screen.queryByText('Visa terminada en 4242')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a Visa terminada en 4242' }));
    expect(screen.getByText('Visa terminada en 4242')).toBeInTheDocument();
  });

  it('going back to the saved card wipes the number and the CVC that were typed', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY }));
    await user.click(screen.getByRole('button', { name: 'Usar otra tarjeta' }));
    await user.type(field('Número de la tarjeta'), CARD_NUMBER);
    await user.type(field('Vence'), '1245');
    await user.type(field('CVC'), CVC);
    expect(field('Número de la tarjeta')).toHaveValue('4242 4242 4242 4242');

    await user.click(screen.getByRole('button', { name: 'Volver a Visa terminada en 4242' }));
    await user.click(screen.getByRole('button', { name: 'Usar otra tarjeta' }));

    expect(field('Número de la tarjeta')).toHaveValue('');
    expect(field('Vence')).toHaveValue('');
    expect(field('CVC')).toHaveValue('');
  });

  it('says it is verifying while the gateway answers', async () => {
    const user = setup();
    let resolve: (summary: CardSummary) => void = noop;
    const onTokenize = jest.fn<(card: CardForm) => Promise<CardSummary>>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    render(modal({ onTokenize }));

    await fillCard(user);
    await user.click(continueButton('Continuar a la entrega'));
    expect(screen.getByRole('button', { name: 'Verificando la tarjeta…' })).toBeDisabled();

    resolve(SUMMARY);
    expect(await screen.findByRole('heading', { name: 'Datos de entrega' })).toBeInTheDocument();
  });

  it("a gateway rejection of the number says 'Esta tarjeta no se puede usar.' on that field", async () => {
    const user = setup();
    const onTokenize = jest
      .fn<(card: CardForm) => Promise<CardSummary>>()
      .mockRejectedValue(new GatewayError('rejected', 'number'));
    render(modal({ onTokenize }));

    await fillCard(user);
    await user.click(continueButton('Continuar a la entrega'));

    expect(await screen.findByText('Esta tarjeta no se puede usar.')).toBeInTheDocument();
    expect(field('Número de la tarjeta')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Número de la tarjeta')).toHaveFocus();
    expect(screen.queryByText(/No pudimos verificar la tarjeta/)).not.toBeInTheDocument();

    await user.clear(field('Número de la tarjeta'));
    expect(screen.queryByText('Esta tarjeta no se puede usar.')).not.toBeInTheDocument();
  });

  it('marks the cvc, the expiry and the holder when the gateway rejects them', async () => {
    const cases = [
      ['cvc', 'CVC', 'Revisa el código de seguridad.'],
      ['expiry', 'Vence', 'Revisa la fecha de vencimiento.'],
      ['holder', 'Nombre como aparece en la tarjeta', 'Revisa el nombre del titular.'],
    ] as const;

    for (const [rejected, label, text] of cases) {
      const user = setup();
      const onTokenize = jest
        .fn<(card: CardForm) => Promise<CardSummary>>()
        .mockRejectedValue(new GatewayError('rejected', rejected));
      const { unmount } = render(modal({ onTokenize }));

      await fillCard(user);
      await user.click(continueButton('Continuar a la entrega'));

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(field(label)).toHaveAttribute('aria-invalid', 'true');
      unmount();
    }
  });

  it("a tokenization failure says 'No pudimos verificar la tarjeta. Revisa los datos o inténtalo de nuevo.'", async () => {
    const user = setup();
    const onTokenize = jest
      .fn<(card: CardForm) => Promise<CardSummary>>()
      .mockRejectedValue(new Error('gateway down'));
    render(modal({ onTokenize }));

    await fillCard(user);
    await user.click(continueButton('Continuar a la entrega'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos verificar la tarjeta. Revisa los datos o inténtalo de nuevo.',
    );
    expect(screen.getByRole('heading', { name: 'Tarjeta de crédito' })).toBeInTheDocument();
    expect(continueButton('Continuar a la entrega')).toBeEnabled();
  });

  it('starts from the saved card and lets the person change the installments', async () => {
    const user = setup();
    const onSubmit = jest.fn();
    render(modal({ savedCard: SUMMARY, initialDelivery: DELIVERY, initialAccepted: true, onSubmit }));

    expect(screen.getByText('Visa terminada en 4242')).toBeInTheDocument();
    expect(screen.getByText('ANA GOMEZ')).toBeInTheDocument();
    await user.selectOptions(field('Cuotas'), '12 cuotas');
    await user.click(continueButton('Continuar a la entrega'));
    await user.click(continueButton('Continuar al resumen'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ card: { ...SUMMARY, installments: 12 } }),
    );
  });

  it('shows the notice only on the card step', async () => {
    const user = setup();
    render(modal({ savedCard: SUMMARY, notice: 'Retomamos donde quedaste.' }));
    expect(screen.getByText('Retomamos donde quedaste.')).toBeInTheDocument();

    await user.click(continueButton('Continuar a la entrega'));
    expect(screen.queryByText('Retomamos donde quedaste.')).not.toBeInTheDocument();
  });
});

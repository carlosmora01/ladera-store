import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { StoreFooter } from '../../../src/ui/kit/StoreFooter';
import { money } from '../../support/money-text';

const footer = (onOpenOrder: () => void = () => undefined) => (
  <MemoryRouter>
    <StoreFooter onOpenOrder={onOpenOrder} deliveryFeeText="$ 9.000" />
  </MemoryRouter>
);

describe('StoreFooter', () => {
  it('states the delivery fee it receives in the shipping perk', () => {
    render(footer());

    const perks = screen.getByRole('region', { name: 'Cómo compramos y enviamos' });
    expect(perks).toHaveAttribute('id', 'envios');
    expect(within(perks).getByText('Envío a toda Colombia')).toBeInTheDocument();
    expect(within(perks).getByText(money('9.000'), { exact: false })).toHaveTextContent(
      '$ 9.000 por pedido. Llega en 2 a 4 días hábiles.',
    );
    expect(within(perks).getByText('Tostado cada lunes')).toBeInTheDocument();
    expect(within(perks).getByText('Pago seguro con tarjeta')).toBeInTheDocument();
  });

  it('opens Mi pedido from the help column', async () => {
    const user = userEvent.setup();
    const onOpenOrder = jest.fn();
    render(footer(onOpenOrder));

    await user.click(screen.getByRole('button', { name: 'Consulta tu pedido' }));

    expect(onOpenOrder).toHaveBeenCalledTimes(1);
  });

  it('is the contentinfo landmark with the contact data and the legal line', () => {
    render(footer());

    const info = screen.getByRole('contentinfo');
    expect(info).toHaveAttribute('id', 'nosotros');
    expect(within(info).getByRole('link', { name: 'hola@example.com' })).toHaveAttribute(
      'href',
      'mailto:hola@example.com',
    );
    expect(within(info).getByText('Medellín, Colombia')).toBeInTheDocument();
    expect(within(info).getByRole('link', { name: 'Envíos y tiempos' })).toHaveAttribute('href', '#envios');
    expect(within(info).getByText('© 2026 Ladera Tostadores. Hecho en Colombia.')).toBeInTheDocument();
  });

  it('lists the accepted cards and names no gateway', () => {
    render(footer());

    const info = screen.getByRole('contentinfo');
    expect(within(info).getByRole('img', { name: 'Visa' })).toBeInTheDocument();
    expect(within(info).getByRole('img', { name: 'Mastercard' })).toBeInTheDocument();
    expect(within(info).getByText('Pagos procesados por una pasarela certificada.')).toBeInTheDocument();
  });
});

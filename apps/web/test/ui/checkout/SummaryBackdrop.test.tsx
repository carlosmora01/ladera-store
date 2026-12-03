import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CardSummary, Quote } from '../../../src/domain/checkout';
import type { DeliveryForm } from '../../../src/domain/validation';
import { SummaryBackdrop } from '../../../src/ui/checkout/SummaryBackdrop';
import { GEISHA, PINK_BOURBON } from '../../support/product-fixtures';
import { money } from '../../support/money-text';

const noop = () => undefined;

const QUOTE: Quote = {
  lines: [
    {
      productId: GEISHA.id,
      name: 'Geisha',
      quantity: 2,
      unitPriceInCents: 9_600_000,
      lineTotalInCents: 19_200_000,
    },
    {
      productId: PINK_BOURBON.id,
      name: 'Pink Bourbon',
      quantity: 1,
      unitPriceInCents: 6_800_000,
      lineTotalInCents: 6_800_000,
    },
  ],
  bags: 3,
  productsInCents: 26_000_000,
  vatInCents: 4_940_000,
  baseFeeInCents: 290_000,
  deliveryFeeInCents: 900_000,
  totalInCents: 32_130_000,
};

const DELIVERY: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '300 123 4567',
  address: 'Carrera 43A # 7-50',
  addressDetail: 'Torre 2, 302',
  city: 'Medellín',
  region: 'Antioquia',
};

const CARD: CardSummary = {
  token: 'tok_fake_1',
  brand: 'VISA',
  last4: '4242',
  holder: 'ANA GOMEZ',
  installments: 1,
  expiresAt: 1_900_000_000_000,
};

type Props = Parameters<typeof SummaryBackdrop>[0];

const backdrop = (props: Partial<Props> = {}) => (
  <SummaryBackdrop
    quote={QUOTE}
    quoteError={false}
    onRetryQuote={noop}
    products={[GEISHA, PINK_BOURBON]}
    delivery={DELIVERY}
    card={CARD}
    paying={false}
    error={null}
    onEdit={noop}
    onPay={noop}
    {...props}
  />
);

describe('SummaryBackdrop', () => {
  it("'Calculando el total…' and Pagar disabled while the quote loads", () => {
    render(backdrop({ quote: null }));

    expect(screen.getByText('Calculando el total…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeDisabled();
    expect(screen.queryByText('Tarifa base')).not.toBeInTheDocument();
  });

  it('shows the quote lines, base fee, delivery and total', () => {
    render(backdrop());

    expect(screen.getByText('2 × Geisha')).toBeInTheDocument();
    expect(screen.getByText('1 × Pink Bourbon')).toBeInTheDocument();
    expect(screen.getByText('IVA (19 %)').parentElement).toHaveTextContent(money('49.400'));
    expect(screen.getByText('Tarifa base').parentElement).toHaveTextContent(money('2.900'));
    expect(screen.getByText('Envío').parentElement).toHaveTextContent(money('9.000'));
    expect(screen.getByText('Total').parentElement).toHaveTextContent(money('321.300'));
    expect(screen.getByText('3 bolsas de 340 g').parentElement?.parentElement).toHaveTextContent(
      money('260.000'),
    );
  });

  it('draws the photo of each product as a thumbnail', () => {
    const geisha = { ...GEISHA, image: '/products/geisha-narino.webp' };
    const { container } = render(backdrop({ products: [geisha, PINK_BOURBON] }));

    const photos = container.querySelectorAll('li img');
    expect(photos).toHaveLength(2);
    expect(photos[0]).toHaveAttribute('src', '/products/geisha-narino-192.webp');
    expect(photos[0]).toHaveAttribute('alt', '');
    expect(photos[0]).toHaveAttribute('width', '24');
    expect(photos[0]).toHaveAttribute('height', '24');
    expect(photos[0]).toHaveAttribute('loading', 'lazy');
    expect(photos[0]).toHaveAttribute('decoding', 'async');
  });

  it('takes the presentation from the catalog and not from a fixed text', () => {
    render(backdrop({ products: [{ ...GEISHA, presentationGrams: 250 }, PINK_BOURBON] }));

    expect(screen.getByText('3 bolsas de 250 g')).toBeInTheDocument();
  });

  it('draws no thumbnail for a product the catalog does not have', () => {
    const { container } = render(backdrop({ products: [PINK_BOURBON] }));

    expect(container.querySelectorAll('li img')).toHaveLength(1);
  });

  it('shows where it ships and how it is paid', () => {
    const { rerender } = render(backdrop());

    expect(screen.getByText(/Carrera 43A # 7-50, Torre 2, 302/)).toBeInTheDocument();
    expect(screen.getByText(/Medellín, Antioquia/)).toBeInTheDocument();
    expect(screen.getByText(/Visa terminada en 4242/)).toBeInTheDocument();
    expect(screen.getByText('En 1 cuota')).toBeInTheDocument();

    rerender(backdrop({ card: { ...CARD, installments: 12 }, delivery: { ...DELIVERY, addressDetail: '' } }));
    expect(screen.getByText('En 12 cuotas')).toBeInTheDocument();
    expect(screen.queryByText(/Torre 2/)).not.toBeInTheDocument();
  });

  it('Pagar shows the total and calls onPay', async () => {
    const user = userEvent.setup();
    const onPay = jest.fn();
    render(backdrop({ onPay }));

    await user.click(screen.getByRole('button', { name: /^Pagar \$\s*321.300$/ }));

    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("while paying says 'Creando la transacción…'", async () => {
    const user = userEvent.setup();
    const onEdit = jest.fn();
    render(backdrop({ paying: true, onEdit }));

    expect(screen.getByRole('button', { name: 'Creando la transacción…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Editar datos' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Volver a tus datos' })).toBeDisabled();

    await user.keyboard('{Escape}');
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('an error shows its text and Editar calls onEdit', async () => {
    const user = userEvent.setup();
    const onEdit = jest.fn();
    render(backdrop({ error: 'El total cambió: ahora es $ 280.000. Revísalo y vuelve a pagar.', onEdit }));

    expect(screen.getByRole('alert')).toHaveTextContent('El total cambió: ahora es $ 280.000.');

    await user.click(screen.getByRole('button', { name: 'Editar datos' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("a quote error says 'No pudimos calcular el total.' with Reintentar", async () => {
    const user = userEvent.setup();
    const onRetryQuote = jest.fn();
    render(backdrop({ quote: null, quoteError: true, onRetryQuote }));

    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos calcular el total.');
    expect(screen.queryByText('Calculando el total…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetryQuote).toHaveBeenCalledTimes(1);
  });

  it('folds the front layer and keeps its content out of the tab order', async () => {
    const user = userEvent.setup();
    const { container } = render(backdrop());
    const toggle = screen.getByRole('button', { name: /Total a pagar/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('#summary-breakdown')).not.toHaveAttribute('inert');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('#summary-breakdown')).toHaveAttribute('inert');
  });

  it('is a modal dialog that closes to editing with Escape', async () => {
    const user = userEvent.setup();
    const onEdit = jest.fn();
    render(backdrop({ onEdit }));

    expect(screen.getByRole('dialog', { name: 'Revisa tu pedido' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('list', { name: 'Paso 3 de 4' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});

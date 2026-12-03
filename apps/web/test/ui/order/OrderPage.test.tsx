import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { OrderPage } from '../../../src/ui/order/OrderPage';
import { makeDelivery, makeTransaction } from '../../support/transaction-view-fixtures';
import { money } from '../../support/money-text';

const noop = () => undefined;

type Props = Parameters<typeof OrderPage>[0];

const page = (props: Partial<Props> = {}) => (
  <MemoryRouter>
    <OrderPage
      cartCount={0}
      initialQuery={null}
      result={{ kind: 'idle' }}
      onSearch={noop}
      onOpenCart={noop}
      onGoToCatalog={noop}
      onOpenOrder={noop}
      paymentPending={false}
      {...props}
    />
  </MemoryRouter>
);

const reference = () => screen.getByLabelText('Referencia');
const email = () => screen.getByLabelText('Correo de la compra');

async function search(user: ReturnType<typeof userEvent.setup>, ref: string, mail = 'ana@example.com') {
  await user.clear(reference());
  await user.type(reference(), ref);
  await user.clear(email());
  await user.type(email(), mail);
  await user.click(screen.getByRole('button', { name: 'Consultar' }));
}

describe('OrderPage, the form', () => {
  it("an old reference shows 'La referencia tiene la forma LAD-7K2Q9DXM4P y te la mostramos al terminar el pago.'", async () => {
    const user = userEvent.setup({ delay: null });
    const onSearch = jest.fn();
    render(page({ onSearch }));

    await search(user, 'LAD-20261128-0001');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'La referencia tiene la forma LAD-7K2Q9DXM4P y te la mostramos al terminar el pago.',
    );
    expect(reference()).toHaveFocus();
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('lad-7k2q9dxm4p searches LAD-7K2Q9DXM4P', async () => {
    const user = userEvent.setup({ delay: null });
    const onSearch = jest.fn();
    render(page({ onSearch }));

    await search(user, 'lad-7k2q9dxm4p', ' ana@example.com ');

    expect(onSearch).toHaveBeenCalledWith({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' });
    expect(reference()).toHaveValue('LAD-7K2Q9DXM4P');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reads O, I and L in the code the way Crockford does', async () => {
    const user = userEvent.setup({ delay: null });
    const onSearch = jest.fn();
    render(page({ onSearch }));

    await search(user, 'lad-7k2q9dxm4p'.replace('9', 'o').replace('4', 'l'));

    expect(onSearch).toHaveBeenCalledWith({ reference: 'LAD-7K2Q0DXM1P', email: 'ana@example.com' });
  });

  it("a bad email says 'Escribe el correo con el que hiciste la compra.'", async () => {
    const user = userEvent.setup({ delay: null });
    const onSearch = jest.fn();
    render(page({ onSearch }));

    await search(user, 'LAD-7K2Q9DXM4P', 'ana@');

    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el correo con el que hiciste la compra.');
    expect(email()).toHaveFocus();
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('starts with the last query in the form without searching by itself', () => {
    const onSearch = jest.fn();
    render(page({ initialQuery: { reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }, onSearch }));

    expect(reference()).toHaveValue('LAD-7K2Q9DXM4P');
    expect(email()).toHaveValue('ana@example.com');
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('says it is searching and blocks a second search', () => {
    render(page({ result: { kind: 'loading' } }));

    expect(screen.getByRole('button', { name: 'Buscando tu pedido…' })).toBeDisabled();
  });
});

describe('OrderPage, the result', () => {
  it('found shows lines, total, status and delivery', () => {
    render(page({ result: { kind: 'found', transaction: makeTransaction() } }));

    const order = screen.getByRole('article', { name: 'LAD-7K2Q9DXM4P' });
    expect(within(order).getByText('Pago aprobado', { selector: 'header span' })).toBeInTheDocument();
    expect(
      within(order).getByText(/28 de noviembre, 11:42 a\.\sm\., a nombre de Ana Gómez/),
    ).toBeInTheDocument();
    expect(within(order).getByText('2 × Geisha').nextElementSibling).toHaveTextContent(money('192.000'));
    expect(within(order).getByText('1 × Pink Bourbon').nextElementSibling).toHaveTextContent(money('68.000'));
    expect(within(order).getByText('Total pagado').nextElementSibling).toHaveTextContent(money('321.300'));
    expect(within(order).getByRole('region', { name: 'Tu envío' })).toBeInTheDocument();
    expect(within(order).getByRole('listitem', { current: 'step' })).toHaveTextContent('Preparando envío');
  });

  it('draws the lines from the transaction, not from the catalog', () => {
    const transaction = makeTransaction({
      lines: [
        {
          productId: 'gone-from-catalog',
          name: 'Lote que ya no está',
          quantity: 1,
          unitPriceInCents: 5_000_000,
          lineTotalInCents: 5_000_000,
        },
      ],
    });
    render(page({ result: { kind: 'found', transaction } }));

    expect(screen.getByText('1 × Lote que ya no está').nextElementSibling).toHaveTextContent(money('50.000'));
  });

  it('leaves out the name of the buyer when it does not come', () => {
    const transaction = makeTransaction({ customer: { email: 'a***@example.com', fullName: null } });
    render(page({ result: { kind: 'found', transaction } }));

    expect(screen.getByText(/28 de noviembre, 11:42 a\.\sm\./)).not.toHaveTextContent('a nombre de');
  });

  it("pending says 'Estamos confirmando el pago con tu banco. El envío se asigna apenas se apruebe.'", () => {
    const transaction = makeTransaction({ status: 'PENDING', delivery: null });
    render(page({ result: { kind: 'found', transaction } }));

    expect(screen.getByText('Pago en proceso')).toBeInTheDocument();
    expect(screen.getByText('Total').nextElementSibling).toHaveTextContent(money('321.300'));
    expect(
      screen.getByText('Estamos confirmando el pago con tu banco. El envío se asigna apenas se apruebe.'),
    ).toBeInTheDocument();
  });

  it('says a payment that was not charged has no delivery', () => {
    const statuses = [
      ['DECLINED', 'Pago rechazado'],
      ['ERROR', 'Pago con error'],
      ['VOIDED', 'Pago anulado'],
    ] as const;
    for (const [code, label] of statuses) {
      const transaction = makeTransaction({ status: code, delivery: null });
      const { unmount } = render(page({ result: { kind: 'found', transaction } }));

      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.getByText('Este pedido no se cobró, así que no tiene envío.')).toBeInTheDocument();
      unmount();
    }
  });

  it('a charged order without a delivery yet never says it was not charged', () => {
    const transaction = makeTransaction({ status: 'APPROVED', delivery: null });
    render(page({ result: { kind: 'found', transaction } }));

    expect(screen.getByText('Tu pago está aprobado. Estamos asignando el envío.')).toBeInTheDocument();
    expect(screen.queryByText(/no se cobró/)).not.toBeInTheDocument();
  });

  it('puts the delivery under the order as an h3 and does not announce the result twice', () => {
    render(page({ result: { kind: 'found', transaction: makeTransaction({ status: 'APPROVED' }) } }));

    expect(screen.getByRole('heading', { level: 3, name: 'Tu envío' })).toBeInTheDocument();
    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('shows the delivery on hold', () => {
    const transaction = makeTransaction({ delivery: makeDelivery({ status: 'ON_HOLD' }) });
    render(page({ result: { kind: 'found', transaction } }));

    expect(screen.getAllByText('Confirmando disponibilidad').length).toBeGreaterThan(0);
  });

  it('missing and error show their texts', () => {
    const { rerender } = render(page({ result: { kind: 'missing' } }));
    expect(
      screen.getByText(
        'No encontramos un pedido con esa referencia y ese correo. Revisa los dos datos e inténtalo de nuevo.',
      ),
    ).toBeInTheDocument();

    rerender(page({ result: { kind: 'error' } }));
    expect(
      screen.getByText('No pudimos consultar tu pedido. Revisa la conexión e inténtalo de nuevo.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No encontramos/)).not.toBeInTheDocument();
  });

  it('moves the focus to the result when the search ends, but not on the first render', () => {
    const { rerender } = render(page({ result: { kind: 'found', transaction: makeTransaction() } }));
    expect(screen.getByRole('article', { name: 'LAD-7K2Q9DXM4P' }).parentElement).not.toHaveFocus();

    rerender(page({ result: { kind: 'loading' } }));
    rerender(page({ result: { kind: 'missing' } }));

    expect(screen.getByText(/No encontramos un pedido/).parentElement).toHaveFocus();
  });
});

describe('OrderPage, the page', () => {
  it('marks Mi pedido as the current page and passes the cart and the pending payment on', async () => {
    const user = userEvent.setup({ delay: null });
    const onOpenCart = jest.fn();
    render(page({ cartCount: 2, paymentPending: true, onOpenCart }));

    const order = screen.getByRole('button', { name: /Mi pedido/ });
    expect(order).toHaveAttribute('aria-current', 'page');
    expect(order).toHaveAttribute('title', 'Tienes un pago en proceso');

    await user.click(screen.getByRole('button', { name: 'Abrir el carrito, 2 bolsas' }));
    expect(onOpenCart).toHaveBeenCalledTimes(1);
  });

  it('states the delivery fee in the footer', () => {
    render(page());

    expect(screen.getByText(/\$\s*9\.000 por pedido/)).toBeInTheDocument();
  });

  it('goes to the catalog from the header', async () => {
    const user = userEvent.setup({ delay: null });
    const onGoToCatalog = jest.fn();
    render(page({ onGoToCatalog }));

    await user.click(screen.getByRole('link', { name: 'Cafés' }));

    expect(onGoToCatalog).toHaveBeenCalledTimes(1);
  });
});

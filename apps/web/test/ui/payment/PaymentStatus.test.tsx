import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { PaymentStatus } from '../../../src/ui/payment/PaymentStatus';
import { makeDelivery, makeTransaction } from '../../support/transaction-view-fixtures';
import { money } from '../../support/money-text';

const noop = () => undefined;

type Props = Parameters<typeof PaymentStatus>[0];

const status = (props: Partial<Props> = {}) => (
  <MemoryRouter>
    <PaymentStatus
      transaction={makeTransaction()}
      cardLabel={{ brand: 'VISA', last4: '4242' }}
      slow={false}
      autoReturnSeconds={null}
      onBackToStore={noop}
      onOpenOrder={noop}
      {...props}
    />
  </MemoryRouter>
);

const pending = (props: Partial<Props> = {}) =>
  status({ transaction: makeTransaction({ status: 'PENDING', delivery: null }), ...props });

describe('PaymentStatus, processing', () => {
  it("processing says 'Procesando tu pago' and 'Cobrando a Visa terminada en 4242'", () => {
    render(pending());

    expect(screen.getByRole('heading', { level: 1, name: 'Procesando tu pago' })).toBeInTheDocument();
    expect(screen.getByText('Cobrando a Visa terminada en 4242')).toBeInTheDocument();
    expect(screen.getByText('txn-test-0001')).toBeInTheDocument();
    expect(screen.getByText(money('271.900'))).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Paso 4 de 4' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not know the card when it did not come', () => {
    render(pending({ cardLabel: null }));

    expect(screen.getByText('Cobrando a tu tarjeta')).toBeInTheDocument();
  });

  it("slow says 'Tu pago sigue en proceso' and both exits call onLeavePending", async () => {
    const user = userEvent.setup();
    const onLeavePending = jest.fn();
    render(pending({ slow: true, onLeavePending, backLabel: 'Volver a Geisha' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Tu pago sigue en proceso' })).toBeInTheDocument();
    expect(screen.getByText('Esperando la confirmación de la pasarela')).toBeInTheDocument();
    expect(screen.getByText('LAD-7K2Q9DXM4P')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver el estado en Mi pedido' }));
    await user.click(screen.getByRole('button', { name: 'Volver a Geisha' }));

    expect(onLeavePending).toHaveBeenNthCalledWith(1, 'order');
    expect(onLeavePending).toHaveBeenNthCalledWith(2, 'store');
  });

  it('offers no exit while it is slow but nobody can leave', () => {
    render(pending({ slow: true }));

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('PaymentStatus, result', () => {
  it("approved says 'Ya estamos preparando tu café para enviarlo a Medellín.' with Bolsas and Total pagado", () => {
    render(status());

    expect(screen.getByRole('heading', { level: 1, name: 'Pago aprobado' })).toBeInTheDocument();
    expect(screen.getByText('Ya estamos preparando tu café para enviarlo a Medellín.')).toBeInTheDocument();
    expect(screen.getByText('Bolsas').nextElementSibling).toHaveTextContent('3');
    expect(screen.getByText('Total pagado').nextElementSibling).toHaveTextContent(money('271.900'));
    expect(screen.getByText('Referencia').nextElementSibling).toHaveTextContent('LAD-7K2Q9DXM4P');
    expect(screen.getByText('Tarjeta').nextElementSibling).toHaveTextContent('Visa terminada en 4242');
    expect(screen.getByRole('region', { name: 'Tu envío' })).toBeInTheDocument();
  });

  it('words the approved payment while the delivery is on hold or missing', () => {
    const { rerender } = render(
      status({ transaction: makeTransaction({ delivery: makeDelivery({ status: 'ON_HOLD' }) }) }),
    );
    expect(
      screen.getAllByText(
        'Tu pago está aprobado. Estamos confirmando que tengamos tus bolsas y te contamos en Mi pedido.',
      ),
    ).not.toHaveLength(0);

    expect(screen.queryByText(/el envío se canceló/)).not.toBeInTheDocument();
    rerender(status({ transaction: makeTransaction({ delivery: null }) }));
    expect(screen.getByText('Ya estamos preparando tu café.')).toBeInTheDocument();
  });

  it('points to Mi pedido with the reference once approved', async () => {
    const user = userEvent.setup();
    const onOpenOrder = jest.fn();
    render(status({ onOpenOrder }));

    expect(screen.getAllByText('LAD-7K2Q9DXM4P').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'consultar tu pedido' }));

    expect(onOpenOrder).toHaveBeenCalledTimes(1);
  });

  it('goes back to the store from the approved result', async () => {
    const user = userEvent.setup();
    const onBackToStore = jest.fn();
    render(status({ onBackToStore, backLabel: 'Volver a Geisha' }));

    await user.click(screen.getByRole('button', { name: 'Volver a Geisha' }));

    expect(onBackToStore).toHaveBeenCalledTimes(1);
  });

  it("declined says 'Pago rechazado' with 'Intentar con otra tarjeta'", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    const onBackToStore = jest.fn();
    render(
      status({
        transaction: makeTransaction({ status: 'DECLINED', delivery: null }),
        onRetry,
        onBackToStore,
      }),
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Pago rechazado' })).toBeInTheDocument();
    expect(screen.getByText('Total').nextElementSibling).toHaveTextContent(money('271.900'));

    await user.click(screen.getByRole('button', { name: 'Intentar con otra tarjeta' }));
    await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onBackToStore).toHaveBeenCalledTimes(1);
  });

  it('has no retry button without onRetry', () => {
    render(status({ transaction: makeTransaction({ status: 'DECLINED', delivery: null }) }));

    expect(screen.queryByRole('button', { name: 'Intentar con otra tarjeta' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a la tienda' })).toBeInTheDocument();
  });

  it("ERROR says 'No pudimos completar el pago'", () => {
    render(status({ transaction: makeTransaction({ status: 'ERROR', delivery: null }), onRetry: noop }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'No pudimos completar el pago' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/no se hizo ningún cobro/)).toBeInTheDocument();
  });

  it("VOIDED says 'Pago anulado'", () => {
    render(status({ transaction: makeTransaction({ status: 'VOIDED', delivery: null }), onRetry: noop }));

    expect(screen.getByRole('heading', { level: 1, name: 'Pago anulado' })).toBeInTheDocument();
    expect(screen.getByText('La pasarela anuló el pago y no quedó ningún cobro.')).toBeInTheDocument();
  });

  it('leaves the card out of the details when it is unknown', () => {
    render(status({ cardLabel: null }));

    expect(screen.queryByText('Tarjeta')).not.toBeInTheDocument();
  });
});

describe('PaymentStatus, countdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const advance = (ms: number) => {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  };

  it("counts down 'Volvemos solos en 20 s.' and calls onBackToStore at 0", () => {
    const onBackToStore = jest.fn();
    render(status({ autoReturnSeconds: 20, onBackToStore }));
    expect(screen.getByText('Volvemos solos en 20 s.')).toBeInTheDocument();

    advance(1_000);
    expect(screen.getByText('Volvemos solos en 19 s.')).toBeInTheDocument();

    advance(18_000);
    expect(screen.getByText('Volvemos solos en 1 s.')).toBeInTheDocument();
    expect(onBackToStore).not.toHaveBeenCalled();

    advance(1_000);
    expect(screen.getByText('Volvemos solos en 0 s.')).toBeInTheDocument();
    expect(onBackToStore).toHaveBeenCalledTimes(1);

    advance(5_000);
    expect(onBackToStore).toHaveBeenCalledTimes(1);
  });

  it('no countdown when autoReturnSeconds is null', () => {
    const onBackToStore = jest.fn();
    render(status({ autoReturnSeconds: null, onBackToStore }));

    advance(60_000);

    expect(screen.queryByText(/Volvemos solos/)).not.toBeInTheDocument();
    expect(onBackToStore).not.toHaveBeenCalled();
  });

  it('does not count down a payment that was not approved', () => {
    const onBackToStore = jest.fn();
    render(
      status({
        transaction: makeTransaction({ status: 'DECLINED', delivery: null }),
        autoReturnSeconds: 20,
        onBackToStore,
      }),
    );

    advance(30_000);

    expect(screen.queryByText(/Volvemos solos/)).not.toBeInTheDocument();
    expect(onBackToStore).not.toHaveBeenCalled();
  });

  it("'Quedarme aquí' stops the countdown and keeps the person on the page", () => {
    const onBackToStore = jest.fn();
    render(status({ autoReturnSeconds: 20, onBackToStore }));
    advance(3_000);

    fireEvent.click(screen.getByRole('button', { name: 'Quedarme aquí' }));
    advance(60_000);

    expect(onBackToStore).not.toHaveBeenCalled();
    expect(screen.queryByText(/Volvemos solos/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quedarme aquí' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a la tienda' })).toBeInTheDocument();
  });

  it("offers 'Quedarme aquí' only while there is a countdown", () => {
    const { rerender } = render(status({ autoReturnSeconds: null }));
    expect(screen.queryByRole('button', { name: 'Quedarme aquí' })).not.toBeInTheDocument();

    rerender(
      status({ transaction: makeTransaction({ status: 'DECLINED', delivery: null }), autoReturnSeconds: 20 }),
    );
    expect(screen.queryByRole('button', { name: 'Quedarme aquí' })).not.toBeInTheDocument();
  });

  it('stops the countdown when it unmounts', () => {
    const onBackToStore = jest.fn();
    const { unmount } = render(status({ autoReturnSeconds: 3, onBackToStore }));

    unmount();
    advance(10_000);

    expect(onBackToStore).not.toHaveBeenCalled();
  });
});

describe('PaymentStatus, focus', () => {
  it('the heading takes the focus when the status changes', () => {
    const { rerender } = render(pending());
    expect(screen.getByRole('heading', { name: 'Procesando tu pago' })).toHaveFocus();

    rerender(pending({ slow: true }));
    expect(screen.getByRole('heading', { name: 'Tu pago sigue en proceso' })).toHaveFocus();

    rerender(status());
    expect(screen.getByRole('heading', { name: 'Pago aprobado' })).toHaveFocus();
  });
});

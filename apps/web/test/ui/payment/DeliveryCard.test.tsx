import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { DeliveryCard } from '../../../src/ui/payment/DeliveryCard';
import { makeDelivery } from '../../support/transaction-view-fixtures';

describe('DeliveryCard', () => {
  it('uses an h2 for its title and an h3 when it sits inside another section', () => {
    const { rerender } = render(<DeliveryCard delivery={makeDelivery()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Tu envío' })).toBeInTheDocument();

    rerender(<DeliveryCard delivery={makeDelivery()} headingLevel={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Tu envío' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('shows the window in Bogotá time', () => {
    render(
      <DeliveryCard
        delivery={makeDelivery({
          estimatedFrom: '2026-12-02T03:00:00.000Z',
          estimatedTo: '2026-12-04T15:00:00.000Z',
        })}
      />,
    );

    expect(screen.getByText('Llega entre el 1 y el 4 de diciembre.')).toBeInTheDocument();
  });

  it('shows the address and city, and only the city when the address does not come', () => {
    const { rerender } = render(<DeliveryCard delivery={makeDelivery()} />);
    expect(screen.getByText(/Carrera 43A # 7-50, Torre 2, 302/)).toBeInTheDocument();
    expect(screen.getByText(/Medellín, Antioquia/)).toBeInTheDocument();

    rerender(<DeliveryCard delivery={makeDelivery({ address: null, addressDetail: null, region: null })} />);
    expect(screen.queryByText(/Carrera 43A/)).not.toBeInTheDocument();
    expect(screen.getByText('Medellín')).toBeInTheDocument();
  });

  it('shows the address without detail', () => {
    render(<DeliveryCard delivery={makeDelivery({ addressDetail: null })} />);

    expect(screen.getByText(/Carrera 43A # 7-50/)).not.toHaveTextContent('Torre');
  });

  it("ON_HOLD says 'Confirmando disponibilidad'", () => {
    render(<DeliveryCard delivery={makeDelivery({ status: 'ON_HOLD' })} />);

    expect(screen.getByText('Confirmando disponibilidad')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tu pago está aprobado. Estamos confirmando que tengamos tus bolsas y te contamos en Mi pedido.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Llega/)).not.toBeInTheDocument();
  });

  it("CANCELLED says 'Envío cancelado' and has no window or timeline", () => {
    render(<DeliveryCard delivery={makeDelivery({ status: 'CANCELLED' })} withTimeline />);

    expect(screen.getByText('Envío cancelado')).toBeInTheDocument();
    expect(screen.queryByText(/^Llega/)).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('marks the current step of the timeline', () => {
    render(<DeliveryCard delivery={makeDelivery({ status: 'SHIPPED' })} withTimeline />);

    const steps = screen.getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      'Pago aprobado',
      'Preparando envío',
      'En camino',
      'Entregado',
    ]);
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, null, 'step', null]);
    expect(steps[0]).toHaveClass('done');
    expect(steps[1]).toHaveClass('done');
    expect(steps[2]).toHaveClass('current');
  });

  it('names the held step on the timeline', () => {
    render(<DeliveryCard delivery={makeDelivery({ status: 'ON_HOLD' })} withTimeline />);

    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Confirmando disponibilidad');
  });

  it('has no timeline unless asked', () => {
    render(<DeliveryCard delivery={makeDelivery()} />);

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tu envío' })).toBeInTheDocument();
    expect(screen.getByText('Preparando envío')).toBeInTheDocument();
  });
});

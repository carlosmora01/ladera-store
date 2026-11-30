import { describe, expect, it } from '@jest/globals';

import { Delivery } from '../../../../src/modules/checkout/domain/delivery.entity.js';
import { LATER, aShippingAddress } from './checkout.fixtures.js';

// Miércoles 2 de diciembre de 2026, 10:00 en Colombia.
const APPROVED_AT = new Date('2026-12-02T15:00:00.000Z');

function schedule(status: 'PREPARING' | 'ON_HOLD' = 'PREPARING', approvedAt = APPROVED_AT): Delivery {
  return Delivery.schedule({
    id: 'del-1',
    transactionId: 'tx-1',
    address: aShippingAddress(),
    approvedAt,
    status,
  });
}

describe('Delivery', () => {
  it('schedules a PREPARING delivery that arrives between 2 and 4 business days after approval', () => {
    const snapshot = schedule().toSnapshot();

    expect(snapshot).toMatchObject({
      id: 'del-1',
      transactionId: 'tx-1',
      status: 'PREPARING',
      approvedAt: APPROVED_AT,
      updatedAt: APPROVED_AT,
      address: { city: 'Bogotá', region: 'Bogotá D. C.' },
    });
    // Miércoles + 2 días hábiles es viernes 4; + 4 es martes 8.
    expect(snapshot.estimatedFrom).toEqual(new Date('2026-12-04T15:00:00.000Z'));
    expect(snapshot.estimatedTo).toEqual(new Date('2026-12-08T15:00:00.000Z'));
  });

  it('schedules an ON_HOLD delivery when there is no stock for a late payment', () => {
    const delivery = schedule('ON_HOLD');

    expect(delivery.status).toBe('ON_HOLD');
    expect(delivery.id).toBe('del-1');
    expect(delivery.transactionId).toBe('tx-1');
    expect(delivery.address.city).toBe('Bogotá');
  });

  it('cancels into a new delivery and keeps the window', () => {
    const preparing = schedule();

    const cancelled = preparing.cancel(LATER);

    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.toSnapshot().updatedAt).toEqual(LATER);
    expect(cancelled.toSnapshot().estimatedFrom).toEqual(preparing.toSnapshot().estimatedFrom);
    expect(preparing.status).toBe('PREPARING');
  });

  it('cancelling twice changes nothing', () => {
    const cancelled = schedule().cancel(LATER);

    expect(cancelled.cancel(new Date('2026-12-03T00:00:00.000Z'))).toBe(cancelled);
  });

  it('restores to an equal delivery', () => {
    const snapshot = schedule('ON_HOLD').cancel(LATER).toSnapshot();

    expect(Delivery.restore(snapshot).toSnapshot()).toEqual(snapshot);
  });

  it('does not share its dates with the caller', () => {
    const delivery = schedule();

    delivery.toSnapshot().estimatedFrom.setFullYear(1999);

    expect(delivery.toSnapshot().estimatedFrom).toEqual(new Date('2026-12-04T15:00:00.000Z'));
  });
});

import { describe, expect, it } from '@jest/globals';

import { PAYMENT_NOT_ACCEPTED } from '../../../../../src/modules/checkout/application/use-cases/place-order.constants.js';
import { unwrap } from '../../domain/checkout.fixtures.js';
import { anOrder, setUpCheckout } from '../checkout.harness.js';

const RAW_REASON = 'INPUT_VALIDATION_ERROR: payment_method.token: Formato inválido';

describe('PlaceOrder when the gateway rejects the charge', () => {
  it('shows the buyer a fixed reason, without the gateway field names', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'rejected', reason: RAW_REASON });

    const { transaction } = unwrap(await harness.placeOrder.execute(anOrder()));

    expect(transaction).toMatchObject({ status: 'ERROR', reason: PAYMENT_NOT_ACCEPTED });
    expect(PAYMENT_NOT_ACCEPTED).not.toMatch(/payment_method|token|INPUT_VALIDATION/);
  });

  it('logs the raw reason with the transaction and reference, and nothing personal', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'rejected', reason: RAW_REASON });
    const order = anOrder();

    const { transaction } = unwrap(await harness.placeOrder.execute(order));

    expect(harness.logger.at('warn')).toContainEqual({
      level: 'warn',
      message: 'the payment gateway rejected the charge',
      context: { transactionId: transaction.id, reference: transaction.reference, reason: RAW_REASON },
    });
    const logged = JSON.stringify(harness.logger.entries);
    for (const personal of [
      order.customer.email,
      order.customer.fullName,
      order.customer.phone,
      order.payment.cardToken,
    ])
      expect(logged).not.toContain(personal);
  });
});

import { describe, expect, it } from '@jest/globals';

import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { anOrder, setUpCheckout } from '../checkout.harness.js';

describe('LookUpTransaction', () => {
  it('shows the whole order to whoever knows the reference and the email, in any case', async () => {
    const { placeOrder, lookUpTransaction } = await setUpCheckout();
    const placed = unwrap(await placeOrder.execute(anOrder())).transaction;

    const found = unwrap(
      await lookUpTransaction.execute({
        reference: placed.reference.toLowerCase(),
        email: ' ANA@example.com ',
      }),
    );

    expect(found).toEqual(placed);
    expect(found.customer).toEqual({
      fullName: 'Ana María Torres',
      email: 'ana@example.com',
      phone: '3001234567',
    });
    expect(found.shipping.address).toBe('Carrera 7 # 71-21');
  });

  it('a wrong email answers the same error as an unknown reference', async () => {
    const { placeOrder, lookUpTransaction } = await setUpCheckout();
    const { reference } = unwrap(await placeOrder.execute(anOrder())).transaction;

    const wrongEmail = unwrapErr(await lookUpTransaction.execute({ reference, email: 'otra@example.com' }));
    const unknownReference = unwrapErr(
      await lookUpTransaction.execute({ reference: 'LAD-ZZZZZZZZZZ', email: 'ana@example.com' }),
    );
    const malformedReference = unwrapErr(
      await lookUpTransaction.execute({ reference: 'not a reference', email: 'ana@example.com' }),
    );

    expect(wrongEmail).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', kind: 'not_found' });
    expect(unknownReference).toEqual(wrongEmail);
    expect(malformedReference).toEqual(wrongEmail);
  });
});

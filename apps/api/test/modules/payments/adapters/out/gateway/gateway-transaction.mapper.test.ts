import { describe, expect, it } from '@jest/globals';

import { rejectionReason } from '../../../../../../src/modules/payments/adapters/out/gateway/gateway-rejection.format.js';
import { toGatewayTransaction } from '../../../../../../src/modules/payments/adapters/out/gateway/gateway-transaction.mapper.js';
import { GATEWAY_TRANSACTION } from '../../../payments.fixtures.js';

describe('gateway transaction mapper', () => {
  it('keeps the id, reference, status and card, in the module own words', () => {
    expect(toGatewayTransaction(GATEWAY_TRANSACTION)).toEqual({
      id: 'charge-123',
      reference: 'LAD-7K2Q9DXM4P',
      status: 'PENDING',
      card: { brand: 'VISA', last4: '4242' },
    });
  });

  it('leaves the card out when the gateway does not give brand and last four', () => {
    const withoutCard = {
      ...GATEWAY_TRANSACTION,
      payment_method: { type: 'CARD', extra: { brand: 'VISA' } },
    };

    expect(toGatewayTransaction(withoutCard)).not.toHaveProperty('card');
  });

  it.each(['42', '42a4', '12345', ' 4242'])(
    'drops the card when last four is %p, not four digits',
    (lastFour) => {
      const raw = {
        ...GATEWAY_TRANSACTION,
        payment_method: { type: 'CARD', extra: { brand: 'VISA', last_four: lastFour } },
      };

      expect(toGatewayTransaction(raw)).toEqual({
        id: 'charge-123',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'PENDING',
      });
    },
  );

  it('drops the card, and keeps the rest, when the gateway sends a null brand or last four', () => {
    const nullBrand = {
      ...GATEWAY_TRANSACTION,
      payment_method: { type: 'CARD', extra: { brand: null, last_four: '4242' } },
    };
    const nullLast4 = {
      ...GATEWAY_TRANSACTION,
      payment_method: { type: 'CARD', extra: { brand: 'VISA', last_four: null } },
    };

    for (const raw of [nullBrand, nullLast4]) {
      expect(toGatewayTransaction(raw)).toEqual({
        id: 'charge-123',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'PENDING',
      });
    }
  });

  it.each([
    ['an unknown status', { status: 'REFUNDED' }],
    ['no id', { id: undefined }],
    ['no reference', { reference: 42 }],
  ])('throws for a transaction with %s, naming the field', (_case, change) => {
    expect(() => toGatewayTransaction({ ...GATEWAY_TRANSACTION, ...change })).toThrow(
      /Unexpected response from the payment gateway \((status|id|reference)\)/,
    );
  });

  it('builds the rejection reason from what the gateway explains', () => {
    expect(rejectionReason(422, { error: { type: 'INPUT_VALIDATION_ERROR', reason: 'Token expired' } })).toBe(
      'Token expired',
    );
    expect(
      rejectionReason(422, {
        error: {
          type: 'INPUT_VALIDATION_ERROR',
          messages: { reference: ['Ya existe'], amount: ['Muy bajo', 'Otro'] },
        },
      }),
    ).toBe('INPUT_VALIDATION_ERROR: reference: Ya existe; amount: Muy bajo, Otro');
    expect(rejectionReason(403, { error: { type: 'FORBIDDEN' } })).toBe('FORBIDDEN');
    expect(rejectionReason(400, 'not an object')).toBe('HTTP 400');
    expect(rejectionReason(400, { error: { reason: 'x'.repeat(1_000) } })).toHaveLength(300);
  });

  it('flattens the nested messages the gateway sends for some 422s', () => {
    const body = {
      error: {
        type: 'INPUT_VALIDATION_ERROR',
        messages: {
          payment_method: { messages: { token: ['Formato inválido'] } },
          customer_data: { phone_number: ['Muy corto', 'Solo números'] },
          reference: ['Ya existe'],
        },
      },
    };

    expect(rejectionReason(422, body)).toBe(
      'INPUT_VALIDATION_ERROR: payment_method.token: Formato inválido; ' +
        'customer_data.phone_number: Muy corto, Solo números; reference: Ya existe',
    );
    expect(rejectionReason(422, { error: { type: 'INPUT_VALIDATION_ERROR', messages: { odd: 42 } } })).toBe(
      'INPUT_VALIDATION_ERROR',
    );
  });
});

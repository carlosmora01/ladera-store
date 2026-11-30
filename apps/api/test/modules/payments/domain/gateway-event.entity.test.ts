import { describe, expect, it } from '@jest/globals';

import { checksumPayload } from '../../../../src/modules/payments/domain/gateway-event-checksum.format.js';
import { parseGatewayEvent } from '../../../../src/modules/payments/domain/gateway-event.entity.js';
import { transactionUpdateOf } from '../../../../src/modules/payments/domain/transaction-update.parser.js';

const DATA = { transaction: { id: '5678-1700000000-11111', status: 'DECLINED', amount_in_cents: 150000 } };
const PROPERTIES = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];

const anEvent = (overrides: Record<string, unknown> = {}) => ({
  event: 'transaction.updated',
  data: DATA,
  environment: 'test',
  signature: { properties: PROPERTIES, checksum: 'abc123' },
  timestamp: 1700000000,
  ...overrides,
});

describe('checksumPayload', () => {
  it('checksumPayload of the documented example', () => {
    expect(
      checksumPayload({ data: DATA, signature: { properties: PROPERTIES }, timestamp: 1700000000 }),
    ).toEqual({
      ok: true,
      value: '5678-1700000000-11111DECLINED1500001700000000',
    });
  });

  it('respects the order of properties as sent', () => {
    const properties = ['transaction.amount_in_cents', 'transaction.id'];

    expect(checksumPayload({ data: DATA, signature: { properties }, timestamp: 1700000000 })).toEqual({
      ok: true,
      value: '1500005678-1700000000-111111700000000',
    });
  });

  it('fails on a missing property path', () => {
    const result = checksumPayload({
      data: DATA,
      signature: { properties: ['transaction.id', 'transaction.nope'] },
      timestamp: 1700000000,
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_EVENT', kind: 'validation' } });
  });

  it.each([
    ['an object', ['transaction']],
    ['a path through a non-object', ['transaction.id.length']],
    ['an empty path', ['']],
  ])('fails on a path that reaches %s', (_case, properties) => {
    expect(checksumPayload({ data: DATA, signature: { properties }, timestamp: 1700000000 }).ok).toBe(false);
  });

  it('never signs an inherited property', () => {
    const transaction = Object.assign(Object.create({ status: 'APPROVED' }) as object, { id: 'charge-1' });

    const result = checksumPayload({
      data: { transaction },
      signature: { properties: ['transaction.id', 'transaction.status'] },
      timestamp: 1700000000,
    });

    expect(result.ok).toBe(false);
  });
});

describe('parseGatewayEvent', () => {
  it('accepts the shape the gateway sends', () => {
    expect(parseGatewayEvent(anEvent())).toEqual({ ok: true, value: anEvent() });
  });

  it('accepts an event without a checksum in the body', () => {
    const signature = { properties: PROPERTIES };

    expect(parseGatewayEvent(anEvent({ signature })).ok).toBe(true);
  });

  it.each([
    ['a body that is not an object', 'transaction.updated'],
    ['no event name', anEvent({ event: undefined })],
    ['data that is not an object', anEvent({ data: 'nope' })],
    ['no environment', anEvent({ environment: 42 })],
    ['properties that are not a list of text', anEvent({ signature: { properties: [1], checksum: 'x' } })],
    ['a timestamp that is not a whole number', anEvent({ timestamp: '1700000000' })],
    ['a checksum that is not text', anEvent({ signature: { properties: PROPERTIES, checksum: 7 } })],
  ])('refuses %s as INVALID_EVENT', (_case, body) => {
    expect(parseGatewayEvent(body)).toMatchObject({ ok: false, error: { code: 'INVALID_EVENT' } });
  });
});

describe('transactionUpdateOf', () => {
  it('reads the charge id, reference, status and card of the transaction', () => {
    const data = {
      transaction: {
        id: 'charge-1',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'APPROVED',
        payment_method: { extra: { brand: 'VISA', last_four: '4242' } },
      },
    };

    expect(transactionUpdateOf(data)).toEqual({
      ok: true,
      value: {
        chargeId: 'charge-1',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'APPROVED',
        card: { brand: 'VISA', last4: '4242' },
      },
    });
  });

  it('leaves the card out when the gateway does not send it', () => {
    expect(
      transactionUpdateOf({ transaction: { id: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'VOIDED' } }),
    ).toEqual({
      ok: true,
      value: { chargeId: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'VOIDED' },
    });
  });

  it('leaves the card out when its last four are not four digits', () => {
    const transaction = { id: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'APPROVED' };
    const withLastFour = (lastFour: string) => ({
      transaction: { ...transaction, payment_method: { extra: { brand: 'VISA', last_four: lastFour } } },
    });

    for (const lastFour of ['424', 'abcd', '42424'])
      expect(transactionUpdateOf(withLastFour(lastFour))).toEqual({
        ok: true,
        value: { chargeId: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'APPROVED' },
      });
  });

  it('reads the status message when the gateway gives one', () => {
    const transaction = { id: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'DECLINED' };

    expect(
      transactionUpdateOf({ transaction: { ...transaction, status_message: 'Fondos insuficientes' } }),
    ).toEqual({
      ok: true,
      value: {
        chargeId: 'charge-1',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'DECLINED',
        statusMessage: 'Fondos insuficientes',
      },
    });
    expect(transactionUpdateOf({ transaction: { ...transaction, status_message: null } })).toEqual({
      ok: true,
      value: { chargeId: 'charge-1', reference: 'LAD-7K2Q9DXM4P', status: 'DECLINED' },
    });
  });

  it('refuses a transaction without id or reference', () => {
    expect(transactionUpdateOf({ transaction: { id: 'charge-1', status: 'APPROVED' } }).ok).toBe(false);
    expect(transactionUpdateOf({}).ok).toBe(false);
  });
});

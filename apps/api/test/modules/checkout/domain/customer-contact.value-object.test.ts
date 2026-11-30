import { describe, expect, it } from '@jest/globals';

import { CustomerContact } from '../../../../src/modules/checkout/domain/customer-contact.value-object.js';
import { normalizeEmail } from '../../../../src/modules/checkout/domain/customer-contact.format.js';
import { unwrap, unwrapErr } from './checkout.fixtures.js';

const valid = { fullName: 'Ana María Torres', email: 'ana@example.com', phone: '3001234567' };

describe('CustomerContact', () => {
  it('accepts a full name, an email and a Colombian mobile phone', () => {
    const contact = unwrap(CustomerContact.create(valid));

    expect(contact).toEqual(valid);
  });

  it('rejects a one-word name', () => {
    for (const fullName of ['Ana', '  Ana  ', '']) {
      const error = unwrapErr(CustomerContact.create({ ...valid, fullName }));

      expect(error).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
        details: { field: 'fullName' },
      });
    }
  });

  it('trims the name and collapses inner spaces', () => {
    const contact = unwrap(CustomerContact.create({ ...valid, fullName: '  Ana   María \t Torres ' }));

    expect(contact.fullName).toBe('Ana María Torres');
  });

  it('normalizes the email to lowercase', () => {
    const contact = unwrap(CustomerContact.create({ ...valid, email: '  Ana.Torres@Example.COM ' }));

    expect(contact.email).toBe('ana.torres@example.com');
  });

  it('normalizeEmail is the rule the contact applies: trimmed and lowercase', () => {
    expect(normalizeEmail('  Ana.Torres@Example.COM ')).toBe('ana.torres@example.com');
    expect(unwrap(CustomerContact.create({ ...valid, email: '  Ana.Torres@Example.COM ' })).email).toBe(
      normalizeEmail('  Ana.Torres@Example.COM '),
    );
  });

  it('rejects an email that is not valid', () => {
    for (const email of [
      'ana',
      'ana@',
      '@example.com',
      'ana@correo',
      'ana@@example.com',
      'a na@example.com',
    ]) {
      const error = unwrapErr(CustomerContact.create({ ...valid, email }));

      expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'email' } });
    }
  });

  it('rejects a phone that does not start with 3 or has 9 digits', () => {
    for (const phone of ['2001234567', '300123456', '30012345678', '300 123 4567', '30012345ab', '']) {
      const error = unwrapErr(CustomerContact.create({ ...valid, phone }));

      expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'phone' } });
    }
  });

  it('accepts a phone of 10 digits that starts with 3', () => {
    expect(CustomerContact.create({ ...valid, phone: '3999999999' }).ok).toBe(true);
  });
});

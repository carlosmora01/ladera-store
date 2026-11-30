import { describe, expect, it } from '@jest/globals';

import { ShippingAddress } from '../../../../src/modules/checkout/domain/shipping-address.value-object.js';
import { unwrap, unwrapErr } from './checkout.fixtures.js';

const valid = {
  address: 'Calle 10 # 5-20',
  addressDetail: 'Apto 301',
  city: 'Medellín',
  region: 'Antioquia',
};

describe('ShippingAddress', () => {
  it('keeps address, detail, city and region', () => {
    expect(unwrap(ShippingAddress.create(valid))).toEqual(valid);
  });

  it('treats the detail as optional and drops a blank one', () => {
    const withoutDetail = { address: valid.address, city: valid.city, region: valid.region };

    expect(unwrap(ShippingAddress.create(withoutDetail)).addressDetail).toBeUndefined();
    expect(unwrap(ShippingAddress.create({ ...valid, addressDetail: '   ' })).addressDetail).toBeUndefined();
  });

  it('trims every text', () => {
    const address = unwrap(
      ShippingAddress.create({
        address: '  Calle 10 # 5-20 ',
        addressDetail: ' Apto 301 ',
        city: ' Medellín ',
        region: valid.region,
      }),
    );

    expect(address).toEqual(valid);
  });

  it('requires the address', () => {
    const error = unwrapErr(ShippingAddress.create({ ...valid, address: '  ' }));

    expect(error).toMatchObject({ code: 'INVALID_ORDER', kind: 'validation', details: { field: 'address' } });
  });

  it('requires a city of 2 to 60 characters', () => {
    for (const city of ['M', ' ', 'x'.repeat(61)]) {
      const error = unwrapErr(ShippingAddress.create({ ...valid, city }));

      expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'city' } });
    }
    expect(ShippingAddress.create({ ...valid, city: 'Cali' }).ok).toBe(true);
    expect(ShippingAddress.create({ ...valid, city: 'x'.repeat(60) }).ok).toBe(true);
  });

  it('rejects an unknown region', () => {
    for (const region of ['Narnia', 'antioquia', 'Bogota D.C.', '']) {
      const error = unwrapErr(ShippingAddress.create({ ...valid, region }));

      expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'region' } });
    }
  });

  it('accepts Bogotá D. C.', () => {
    expect(ShippingAddress.create({ ...valid, city: 'Bogotá', region: 'Bogotá D. C.' }).ok).toBe(true);
  });
});

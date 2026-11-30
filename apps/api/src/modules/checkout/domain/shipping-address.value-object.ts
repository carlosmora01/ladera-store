// A dónde se entrega. Es un objeto de valor de solo datos, como CustomerContact. La ciudad es texto libre
// (2 a 60 caracteres) y el departamento tiene que ser uno de la lista oficial.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';
import { isColombiaRegion } from './colombia-regions.js';

const CITY_LENGTH = { min: 2, max: 60 } as const;

export interface ShippingAddress {
  readonly address: string;
  readonly addressDetail?: string;
  readonly city: string;
  readonly region: string;
}

export const ShippingAddress = {
  create(input: {
    address: string;
    addressDetail?: string;
    city: string;
    region: string;
  }): Result<ShippingAddress, InvalidOrder> {
    const address = input.address.trim();
    if (address === '') {
      return err(invalidOrder('address', 'The address is required.'));
    }
    const city = input.city.trim();
    if (city.length < CITY_LENGTH.min || city.length > CITY_LENGTH.max) {
      return err(
        invalidOrder(
          'city',
          `The city must have from ${String(CITY_LENGTH.min)} to ${String(CITY_LENGTH.max)} characters.`,
        ),
      );
    }
    if (!isColombiaRegion(input.region)) {
      return err(
        invalidOrder('region', 'The region must be one of the departments of Colombia or Bogotá D. C.'),
      );
    }
    // El detalle es opcional: en blanco no se guarda.
    const addressDetail = input.addressDetail?.trim() ?? '';
    return ok({
      address,
      ...(addressDetail === '' ? {} : { addressDetail }),
      city,
      region: input.region,
    });
  },
};

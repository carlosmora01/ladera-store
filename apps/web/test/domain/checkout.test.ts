import { describe, expect, it } from '@jest/globals';

import type { CartLine } from '../../src/domain/cart';
import {
  buildPlaceOrderRequest,
  CARD_TOKEN_MAX_AGE_MS,
  isCardUsable,
  type Acceptance,
  type CardSummary,
  type Quote,
} from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';

const quote: Quote = {
  lines: [
    {
      productId: 'pink-bourbon-huila',
      name: 'Pink Bourbon',
      quantity: 2,
      unitPriceInCents: 6_800_000,
      lineTotalInCents: 13_600_000,
    },
  ],
  bags: 2,
  productsInCents: 13_600_000,
  vatInCents: 2_584_000,
  baseFeeInCents: 290_000,
  deliveryFeeInCents: 900_000,
  totalInCents: 17_374_000,
};

const card: CardSummary = {
  token: 'tok_fake_abcd1234_4242',
  brand: 'VISA',
  last4: '4242',
  holder: 'CARLOS PEREZ',
  installments: 3,
  expiresAt: 1_800_000,
};

const acceptance: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};

const delivery: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '311 234 5678',
  address: 'Calle 10 # 5-20',
  addressDetail: 'Apto 301',
  city: 'Medellín',
  region: 'Antioquia',
};

const lines: readonly CartLine[] = [{ productId: 'pink-bourbon-huila', quantity: 2 }];

describe('buildPlaceOrderRequest', () => {
  it('sends the quote total as expectedTotalInCents and only the card token', () => {
    const request = buildPlaceOrderRequest({ lines, quote, delivery, card, acceptance });

    expect(request).toEqual({
      items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
      expectedTotalInCents: 17_374_000,
      customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
      shipping: {
        address: 'Calle 10 # 5-20',
        addressDetail: 'Apto 301',
        city: 'Medellín',
        region: 'Antioquia',
      },
      payment: {
        cardToken: 'tok_fake_abcd1234_4242',
        installments: 3,
        acceptanceToken: 'fake-end-user-policy',
        personalAuthToken: 'fake-personal-data-auth',
      },
    });
    expect(Object.keys(request.payment).sort()).toEqual([
      'acceptanceToken',
      'cardToken',
      'installments',
      'personalAuthToken',
    ]);
    const body = JSON.stringify(request);
    expect(body).not.toContain('CARLOS PEREZ');
    expect(body).not.toContain('VISA');
  });

  it('sends the phone as ten digits', () => {
    const request = buildPlaceOrderRequest({
      lines,
      quote,
      delivery: { ...delivery, phone: '(311) 234-5678' },
      card,
      acceptance,
    });
    expect(request.customer.phone).toBe('3112345678');
  });

  it('omits an empty addressDetail', () => {
    for (const addressDetail of ['', '   ']) {
      const request = buildPlaceOrderRequest({
        lines,
        quote,
        delivery: { ...delivery, addressDetail },
        card,
        acceptance,
      });
      expect(request.shipping).toEqual({ address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' });
      expect('addressDetail' in request.shipping).toBe(false);
    }
  });

  it('trims the text the person typed', () => {
    const request = buildPlaceOrderRequest({
      lines,
      quote,
      delivery: {
        ...delivery,
        fullName: '  Ana Gómez ',
        email: ' ana@example.com ',
        address: ' Calle 10 # 5-20 ',
        addressDetail: ' Apto 301 ',
        city: ' Medellín ',
      },
      card,
      acceptance,
    });
    expect(request.customer).toEqual({
      fullName: 'Ana Gómez',
      email: 'ana@example.com',
      phone: '3112345678',
    });
    expect(request.shipping).toEqual({
      address: 'Calle 10 # 5-20',
      addressDetail: 'Apto 301',
      city: 'Medellín',
      region: 'Antioquia',
    });
  });

  it('keeps only the product and the quantity of each line', () => {
    const priced = [{ productId: 'pink-bourbon-huila', quantity: 2, lineTotalInCents: 13_600_000 }];
    const request = buildPlaceOrderRequest({ lines: priced, quote, delivery, card, acceptance });
    expect(request.items).toEqual([{ productId: 'pink-bourbon-huila', quantity: 2 }]);
  });
});

describe('isCardUsable', () => {
  it('is true before expiresAt', () => {
    expect(isCardUsable(card, card.expiresAt - 1)).toBe(true);
  });

  it('is false at expiresAt and after it', () => {
    expect(isCardUsable(card, card.expiresAt)).toBe(false);
    expect(isCardUsable(card, card.expiresAt + 1)).toBe(false);
  });

  it('is false without a card', () => {
    expect(isCardUsable(null, 0)).toBe(false);
  });
});

describe('CARD_TOKEN_MAX_AGE_MS', () => {
  it('is 30 minutes', () => {
    expect(CARD_TOKEN_MAX_AGE_MS).toBe(30 * 60 * 1000);
  });
});

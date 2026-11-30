import { describe, expect, it } from '@jest/globals';

import { failureOf } from '../../support/failure-of';
import { ConnectionError } from '../../../src/ports/port.errors';
import { sentJson } from '../../support/scripted-fetch';
import {
  errorBody,
  money,
  ownerTransactionView,
  productView,
  publicTransactionView,
  quoteView,
  setup,
} from '../../support/store-api-views';

describe('listProducts', () => {
  it('lists products mapping price.amountInCents and image', async () => {
    const { api, fetchFn } = setup([{ json: [productView] }]);

    const products = await api.listProducts();

    expect(products).toEqual([
      {
        id: 'pink-bourbon-huila',
        name: 'Pink Bourbon',
        region: 'Huila',
        origin: 'Finca El Mirador, Pitalito, Huila',
        description: 'Un lote pequeño.',
        notes: ['Frambuesa', 'Panela', 'Jazmín'],
        altitudeMeters: 1750,
        process: 'Lavado',
        presentationGrams: 340,
        lot: '07',
        lotSize: 60,
        stock: 24,
        priceInCents: 6_800_000,
        image: '/products/pink-bourbon-huila.webp',
        isNewLot: false,
      },
    ]);
    expect(fetchFn.calls[0]?.url).toBe('/api/v1/products');
  });

  it('a product in USD is invalid-response', async () => {
    const { api } = setup([
      { json: [{ ...productView, price: { amountInCents: 6_800_000, currency: 'USD' } }] },
    ]);

    const error = await failureOf(api.listProducts());

    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'invalid-response' });
  });

  it('an image that is not a relative /products/<name>.webp path is invalid-response', async () => {
    const images = [
      'https://cdn.example.com/products/pink-bourbon-huila.webp',
      '//cdn.example.com/products/pink-bourbon-huila.webp',
      'javascript:alert(1)',
      'data:image/webp;base64,AAAA',
      '/products/../secret.webp',
      '/products/pink-bourbon-huila.png',
      '/products/Pink.webp',
      '/products/pink-bourbon-huila.webp?x=1',
      'products/pink-bourbon-huila.webp',
      '',
    ];

    for (const image of images) {
      const { api } = setup([{ json: [{ ...productView, image }] }]);
      await expect(api.listProducts()).rejects.toMatchObject({ reason: 'invalid-response' });
    }
  });

  it('a product without image or with the old palette is invalid-response', async () => {
    const withoutImage = Object.fromEntries(Object.entries(productView).filter(([key]) => key !== 'image'));
    const { api } = setup([
      { json: [withoutImage] },
      { json: [{ ...withoutImage, palette: { color: '#f0b23a', colorDeep: '#c98a17' } }] },
    ]);

    await expect(api.listProducts()).rejects.toMatchObject({ reason: 'invalid-response' });
    await expect(api.listProducts()).rejects.toMatchObject({ reason: 'invalid-response' });
  });

  it('a body that is not a list of products is invalid-response', async () => {
    for (const json of [productView, { items: [productView] }, [{ ...productView, process: 'Tostado' }]]) {
      const { api } = setup([{ json }]);
      await expect(api.listProducts()).rejects.toMatchObject({ reason: 'invalid-response' });
    }
  });

  it('sends the headers of every request and strips the trailing slash of the base', async () => {
    const { api, fetchFn } = setup([{ json: [] }], '/api/v1/');

    await api.listProducts();

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/products');
    expect(call?.init).toMatchObject({
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(call?.init.body).toBeUndefined();
  });
});

describe('quoteOrder', () => {
  it('posts the quote items and maps every amount', async () => {
    const { api, fetchFn } = setup([{ json: quoteView }]);

    const quote = await api.quoteOrder([
      { productId: 'pink-bourbon-huila', quantity: 2 },
      { productId: 'geisha-narino', quantity: 1 },
    ]);

    expect(quote).toEqual({
      lines: [
        {
          productId: 'pink-bourbon-huila',
          name: 'Pink Bourbon',
          quantity: 2,
          unitPriceInCents: 6_800_000,
          lineTotalInCents: 13_600_000,
        },
        {
          productId: 'geisha-narino',
          name: 'Geisha',
          quantity: 1,
          unitPriceInCents: 9_600_000,
          lineTotalInCents: 9_600_000,
        },
      ],
      bags: 3,
      productsInCents: 23_200_000,
      baseFeeInCents: 290_000,
      deliveryFeeInCents: 900_000,
      totalInCents: 24_390_000,
    });
    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/checkout/quotes');
    expect(call?.init).toMatchObject({
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    });
    expect(sentJson(call)).toEqual({
      items: [
        { productId: 'pink-bourbon-huila', quantity: 2 },
        { productId: 'geisha-narino', quantity: 1 },
      ],
    });
    expect(call?.init.headers).not.toHaveProperty('Idempotency-Key');
  });

  it('sends only the product and the quantity of each item', async () => {
    const { api, fetchFn } = setup([{ json: quoteView }]);
    const priced = [{ productId: 'pink-bourbon-huila', quantity: 2, lineTotalInCents: 13_600_000 }];

    await api.quoteOrder(priced);

    expect(sentJson(fetchFn.calls[0])).toEqual({
      items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
    });
  });
});

describe('transactions', () => {
  it('getTransaction encodes the id', async () => {
    const { api, fetchFn } = setup([{ json: publicTransactionView }]);

    await api.getTransaction('a/b c?d');

    expect(fetchFn.calls[0]?.url).toBe('/api/v1/transactions/a%2Fb%20c%3Fd');
    expect(fetchFn.calls[0]?.init.method).toBe('GET');
  });

  it('lookUp sends reference and email in the body and never in the URL', async () => {
    const { api, fetchFn } = setup([{ json: ownerTransactionView }]);

    await api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@correo.com' });

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/transactions/lookup');
    expect(call?.init.method).toBe('POST');
    expect(sentJson(call)).toEqual({
      reference: 'LAD-7K2Q9DXM4P',
      email: 'ana@correo.com',
    });
    expect(call?.url).not.toContain('ana');
    expect(call?.url).not.toContain('LAD-');
  });

  it('a public view keeps the masked email and null address', async () => {
    const { api } = setup([{ json: publicTransactionView }]);

    const transaction = await api.getTransaction(ownerTransactionView.id);

    expect(transaction.customer).toEqual({ email: 'a***@correo.com', fullName: null });
    expect(transaction.delivery).toEqual({
      status: 'PREPARING',
      city: 'Medellín',
      estimatedFrom: '2026-12-01T15:00:00.000Z',
      estimatedTo: '2026-12-03T15:00:00.000Z',
      address: null,
      addressDetail: null,
      region: null,
    });
  });

  it('maps the owner view completely', async () => {
    const { api } = setup([{ json: ownerTransactionView }]);

    const transaction = await api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@correo.com' });

    expect(transaction).toEqual({
      id: ownerTransactionView.id,
      reference: 'LAD-7K2Q9DXM4P',
      status: 'APPROVED',
      createdAt: '2026-11-27T15:00:00.000Z',
      lines: [
        {
          productId: 'pink-bourbon-huila',
          name: 'Pink Bourbon',
          quantity: 2,
          unitPriceInCents: 6_800_000,
          lineTotalInCents: 13_600_000,
        },
        {
          productId: 'sidra-antioquia',
          name: 'Sidra',
          quantity: 1,
          unitPriceInCents: 8_400_000,
          lineTotalInCents: 8_400_000,
        },
      ],
      bags: 3,
      totalInCents: 23_190_000,
      installments: 3,
      card: { brand: 'VISA', last4: '4242' },
      customer: { email: 'ana@correo.com', fullName: 'Ana Gómez' },
      delivery: {
        status: 'PREPARING',
        city: 'Medellín',
        estimatedFrom: '2026-12-01T15:00:00.000Z',
        estimatedTo: '2026-12-03T15:00:00.000Z',
        address: 'Calle 10 # 5-20',
        addressDetail: 'Apto 301',
        region: 'Antioquia',
      },
    });
  });

  it('bags are the sum of the lines', async () => {
    const lines = [1, 2, 4].map((quantity, index) => ({
      productId: `coffee-${index}`,
      name: `Coffee ${index}`,
      quantity,
      unitPrice: money(1_000_000),
      lineTotal: money(1_000_000 * quantity),
    }));
    const { api } = setup([{ json: { ...ownerTransactionView, lines } }]);

    expect((await api.getTransaction('x')).bags).toBe(7);
  });

  it('a transaction without card or delivery maps to nulls, and an unknown brand to UNKNOWN', async () => {
    const { api } = setup([
      { json: { ...ownerTransactionView, status: 'PENDING', card: undefined, delivery: null } },
      { json: { ...ownerTransactionView, card: { brand: 'AMEX', last4: '0005' } } },
      { json: { ...ownerTransactionView, card: { brand: 'mastercard', last4: '4444' } } },
    ]);

    const pending = await api.getTransaction('x');
    expect(pending).toMatchObject({ status: 'PENDING', card: null, delivery: null });
    expect((await api.getTransaction('x')).card).toEqual({ brand: 'UNKNOWN', last4: '0005' });
    expect((await api.getTransaction('x')).card).toEqual({ brand: 'MASTERCARD', last4: '4444' });
  });

  it('404 TRANSACTION_NOT_FOUND', async () => {
    const { api } = setup([{ status: 404, json: errorBody('TRANSACTION_NOT_FOUND') }]);

    await expect(api.getTransaction('missing')).rejects.toMatchObject({
      code: 'TRANSACTION_NOT_FOUND',
      status: 404,
    });
  });
});

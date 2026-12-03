import { describe, expect, it } from '@jest/globals';

import { failureOf } from '../../support/failure-of';
import { ConnectionError } from '../../../src/ports/port.errors';
import { sentJson } from '../../support/scripted-fetch';
import {
  errorBody,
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
      vatInCents: 4_408_000,
      baseFeeInCents: 290_000,
      deliveryFeeInCents: 900_000,
      totalInCents: 28_798_000,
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

const order = { reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' };

describe('transactions', () => {
  it('getTransaction encodes the id', async () => {
    const { api, fetchFn } = setup([{ json: publicTransactionView }]);

    await api.getTransaction('a/b c?d');

    expect(fetchFn.calls[0]?.url).toBe('/api/v1/transactions/a%2Fb%20c%3Fd');
    expect(fetchFn.calls[0]?.init.method).toBe('GET');
  });

  it('lookUp sends reference and email in the body and never in the URL', async () => {
    const { api, fetchFn } = setup([{ json: ownerTransactionView }]);

    await api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' });

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/transactions/lookup');
    expect(call?.init.method).toBe('POST');
    expect(sentJson(call)).toEqual({
      reference: 'LAD-7K2Q9DXM4P',
      email: 'ana@example.com',
    });
    expect(call?.url).not.toContain('ana');
    expect(call?.url).not.toContain('LAD-');
  });

  it('a public view keeps the masked email and null address', async () => {
    const { api } = setup([{ json: publicTransactionView }]);

    const transaction = await api.getTransaction(ownerTransactionView.id);

    expect(transaction.customer).toEqual({ email: 'a***@example.com', fullName: null });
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

    const transaction = await api.lookUpTransaction({
      reference: 'LAD-7K2Q9DXM4P',
      email: 'ana@example.com',
    });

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
      totalInCents: 27_370_000,
      installments: 3,
      card: { brand: 'VISA', last4: '4242' },
      customer: { email: 'ana@example.com', fullName: 'Ana Gómez' },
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

  it('bags are the ones the API counts', async () => {
    const { api } = setup([{ json: { ...ownerTransactionView, bags: 7 } }]);

    expect((await api.lookUpTransaction(order)).bags).toBe(7);
  });

  it('an order without card or delivery maps to nulls, and an unknown brand to UNKNOWN', async () => {
    const { api } = setup([
      { json: { ...ownerTransactionView, status: 'PENDING', card: null, delivery: null } },
      { json: { ...ownerTransactionView, status: 'PENDING', card: undefined, delivery: null } },
      { json: { ...ownerTransactionView, card: { brand: 'AMEX', last4: '0005' } } },
      { json: { ...ownerTransactionView, card: { brand: 'mastercard', last4: '4444' } } },
    ]);

    expect(await api.lookUpTransaction(order)).toMatchObject({
      status: 'PENDING',
      card: null,
      delivery: null,
    });
    expect(await api.lookUpTransaction(order)).toMatchObject({
      status: 'PENDING',
      card: null,
      delivery: null,
    });
    expect((await api.lookUpTransaction(order)).card).toEqual({ brand: 'UNKNOWN', last4: '0005' });
    expect((await api.lookUpTransaction(order)).card).toEqual({ brand: 'MASTERCARD', last4: '4444' });
  });

  it('an address without detail maps addressDetail to null', async () => {
    const shipping = { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' };
    const { api } = setup([{ json: { ...ownerTransactionView, shipping } }]);

    expect((await api.lookUpTransaction(order)).delivery).toMatchObject({
      address: 'Calle 10 # 5-20',
      addressDetail: null,
    });
  });

  it('a public view that carries the owner fields is still read as public', async () => {
    const { api } = setup([
      { json: { ...publicTransactionView, customer: { fullName: 'Ana', email: 'ana@example.com' } } },
    ]);

    expect((await api.getTransaction('x')).customer).toEqual({ email: 'a***@example.com', fullName: null });
  });

  it('the owner view does not pass for the public one: the API sends the masked email at the top level', async () => {
    const { api } = setup([{ json: ownerTransactionView }]);

    await expect(failureOf(api.getTransaction('x'))).resolves.toMatchObject({ reason: 'invalid-response' });
  });

  it('a card that does not end in four digits is invalid-response', async () => {
    const { api } = setup([
      { json: { ...ownerTransactionView, card: { brand: 'VISA', last4: '42' } } },
      { json: { ...ownerTransactionView, card: { brand: 'VISA', last4: '4a42' } } },
    ]);

    await expect(failureOf(api.lookUpTransaction(order))).resolves.toMatchObject({
      reason: 'invalid-response',
    });
    await expect(failureOf(api.lookUpTransaction(order))).resolves.toMatchObject({
      reason: 'invalid-response',
    });
  });

  it('404 TRANSACTION_NOT_FOUND', async () => {
    const { api } = setup([{ status: 404, json: errorBody('TRANSACTION_NOT_FOUND') }]);

    await expect(api.getTransaction('missing')).rejects.toMatchObject({
      code: 'TRANSACTION_NOT_FOUND',
      status: 404,
    });
  });
});

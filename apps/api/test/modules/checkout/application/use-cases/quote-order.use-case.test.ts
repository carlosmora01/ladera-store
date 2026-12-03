import { describe, expect, it } from '@jest/globals';

import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { CATURRA, GEISHA, PINK_BOURBON, setUpCheckout } from '../checkout.harness.js';

describe('QuoteOrder', () => {
  it('totals the products, the base fee and the delivery with money in cents', async () => {
    const { quoteOrder } = await setUpCheckout();

    const quote = unwrap(
      await quoteOrder.execute({
        items: [
          { productId: PINK_BOURBON, quantity: 2 },
          { productId: GEISHA, quantity: 1 },
        ],
      }),
    );

    expect(quote.bags).toBe(3);
    expect(quote.productAmount).toEqual({ amountInCents: 23_200_000, currency: 'COP' });
    expect(quote.vat).toEqual({ amountInCents: 4_408_000, currency: 'COP' });
    expect(quote.baseFee).toEqual({ amountInCents: 290_000, currency: 'COP' });
    expect(quote.deliveryFee).toEqual({ amountInCents: 900_000, currency: 'COP' });
    expect(quote.total).toEqual({ amountInCents: 28_798_000, currency: 'COP' });
    expect(quote.lines[0]).toEqual({
      productId: PINK_BOURBON,
      name: 'Pink Bourbon',
      quantity: 2,
      unitPrice: { amountInCents: 6_800_000, currency: 'COP' },
      lineTotal: { amountInCents: 13_600_000, currency: 'COP' },
    });
  });

  it('answers PRODUCT_NOT_FOUND for a coffee that does not exist', async () => {
    const { quoteOrder } = await setUpCheckout();

    const error = unwrapErr(
      await quoteOrder.execute({ items: [{ productId: 'unknown-coffee', quantity: 1 }] }),
    );

    expect(error).toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      kind: 'not_found',
      details: { productId: 'unknown-coffee' },
    });
  });

  it('answers OUT_OF_STOCK with what is available of every short coffee', async () => {
    const { quoteOrder } = await setUpCheckout();

    const error = unwrapErr(
      await quoteOrder.execute({
        items: [
          { productId: GEISHA, quantity: 5 },
          { productId: CATURRA, quantity: 1 },
        ],
      }),
    );

    expect(error).toMatchObject({
      code: 'OUT_OF_STOCK',
      kind: 'conflict',
      details: {
        shortages: [
          { productId: GEISHA, available: 3 },
          { productId: CATURRA, available: 0 },
        ],
      },
    });
  });

  it('answers INVALID_ORDER for a bad line, an empty order and a repeated coffee', async () => {
    const { quoteOrder } = await setUpCheckout();

    for (const items of [
      [{ productId: GEISHA, quantity: 0 }],
      [{ productId: GEISHA, quantity: 6 }],
      [],
      [
        { productId: GEISHA, quantity: 1 },
        { productId: GEISHA, quantity: 1 },
      ],
    ]) {
      expect(unwrapErr(await quoteOrder.execute({ items }))).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
      });
    }
  });

  it('rejects too many or repeated coffees without reading the catalog', async () => {
    let reads = 0;
    const { quoteOrder } = await setUpCheckout({
      decorateCatalog: (catalog) => ({
        findByIds: (ids) => {
          reads += 1;
          return catalog.findByIds(ids);
        },
      }),
    });
    const seven = Array.from({ length: 7 }, (_, index) => ({
      productId: `coffee-${String(index)}`,
      quantity: 1,
    }));
    const repeated = [
      { productId: GEISHA, quantity: 1 },
      { productId: GEISHA, quantity: 2 },
    ];

    for (const items of [seven, repeated, []]) {
      expect(unwrapErr(await quoteOrder.execute({ items }))).toMatchObject({ code: 'INVALID_ORDER' });
    }

    expect(reads).toBe(0);
  });

  it('does not reserve anything', async () => {
    const { quoteOrder, stockOf } = await setUpCheckout();

    await quoteOrder.execute({ items: [{ productId: GEISHA, quantity: 2 }] });

    expect(await stockOf(GEISHA)).toBe(3);
  });
});

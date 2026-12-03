import { describe, expect, it } from '@jest/globals';

import { Quote } from '../../../../src/modules/checkout/domain/quote.value-object.js';
import type { CatalogItem } from '../../../../src/modules/checkout/domain/quote.types.js';
import {
  CATALOG,
  CATURRA,
  GEISHA,
  PINK_BOURBON,
  SIDRA,
  line,
  unwrap,
  unwrapErr,
} from './checkout.fixtures.js';

describe('Quote', () => {
  it('2 Pink Bourbon, 1 Geisha and 1 Sidra total 38 794 000 cents, with 19 % VAT on the products', () => {
    const quote = unwrap(Quote.calculate([line(PINK_BOURBON, 2), line(GEISHA, 1), line(SIDRA, 1)], CATALOG));

    expect(quote.bags).toBe(4);
    expect(quote.productAmount.amountInCents).toBe(31_600_000);
    expect(quote.vat.amountInCents).toBe(6_004_000);
    expect(quote.baseFee.amountInCents).toBe(290_000);
    expect(quote.deliveryFee.amountInCents).toBe(900_000);
    expect(quote.total.amountInCents).toBe(38_794_000);
    expect(quote.total.currency).toBe('COP');
  });

  it('prices every line with the unit price and the line total', () => {
    const quote = unwrap(Quote.calculate([line(PINK_BOURBON, 2), line(GEISHA, 1)], CATALOG));

    expect(quote.lines).toHaveLength(2);
    const [pink, geisha] = quote.lines;
    expect(pink).toMatchObject({ productId: PINK_BOURBON, name: 'Pink Bourbon', quantity: 2 });
    expect(pink?.unitPrice.amountInCents).toBe(6_800_000);
    expect(pink?.lineTotal.amountInCents).toBe(13_600_000);
    expect(geisha?.lineTotal.amountInCents).toBe(9_600_000);
  });

  it('charges base fee and delivery once regardless of bags', () => {
    const oneBag = unwrap(Quote.calculate([line(PINK_BOURBON, 1)], CATALOG));
    const fiveBags = unwrap(Quote.calculate([line(PINK_BOURBON, 5)], CATALOG));

    expect(fiveBags.baseFee.amountInCents).toBe(oneBag.baseFee.amountInCents);
    expect(fiveBags.deliveryFee.amountInCents).toBe(oneBag.deliveryFee.amountInCents);
    expect(fiveBags.total.amountInCents - oneBag.total.amountInCents).toBe(4 * 6_800_000 + 5_168_000);
  });

  it('reports every shortage', () => {
    const error = unwrapErr(
      Quote.calculate([line(PINK_BOURBON, 2), line(GEISHA, 5), line(CATURRA, 1)], CATALOG),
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

  it('accepts exactly the stock that is available', () => {
    expect(Quote.calculate([line(GEISHA, 3)], CATALOG).ok).toBe(true);
  });

  it('rejects duplicated coffees and more than 6 coffees', () => {
    const duplicated = unwrapErr(Quote.calculate([line(PINK_BOURBON, 1), line(PINK_BOURBON, 2)], CATALOG));
    expect(duplicated).toMatchObject({
      code: 'INVALID_ORDER',
      kind: 'validation',
      details: { field: 'items' },
    });

    const seven = Array.from({ length: 7 }, (_, index) => line(`coffee-${String(index)}`, 1));
    const tooMany = unwrapErr(Quote.calculate(seven, CATALOG));
    expect(tooMany).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'items' } });
  });

  it('accepts exactly 6 coffees', () => {
    const items: CatalogItem[] = Array.from({ length: 6 }, (_, index) => ({
      productId: `coffee-${String(index)}`,
      name: `Coffee ${String(index)}`,
      priceInCents: 1_000_000,
      stock: 10,
    }));
    const lines = items.map((item) => line(item.productId, 1));

    expect(unwrap(Quote.calculate(lines, items)).total.amountInCents).toBe(
      6_000_000 + 1_140_000 + 290_000 + 900_000,
    );
  });

  it('rejects an empty order', () => {
    const error = unwrapErr(Quote.calculate([], CATALOG));

    expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'items' } });
  });

  it('answers PRODUCT_NOT_FOUND for a coffee that is not in the catalog, before any shortage', () => {
    const error = unwrapErr(Quote.calculate([line(GEISHA, 5), line('unknown-coffee', 1)], CATALOG));

    expect(error).toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      kind: 'not_found',
      details: { productId: 'unknown-coffee' },
    });
  });

  it('restores from its snapshot keeping the frozen amounts', () => {
    const quote = unwrap(Quote.calculate([line(PINK_BOURBON, 2), line(SIDRA, 1)], CATALOG));
    const snapshot = quote.toSnapshot();

    expect(snapshot).toEqual({
      lines: [
        {
          productId: PINK_BOURBON,
          name: 'Pink Bourbon',
          quantity: 2,
          unitPriceInCents: 6_800_000,
          lineTotalInCents: 13_600_000,
        },
        {
          productId: SIDRA,
          name: 'Sidra',
          quantity: 1,
          unitPriceInCents: 8_400_000,
          lineTotalInCents: 8_400_000,
        },
      ],
      bags: 3,
      productAmountInCents: 22_000_000,
      vatInCents: 4_180_000,
      baseFeeInCents: 290_000,
      deliveryFeeInCents: 900_000,
      totalInCents: 27_370_000,
    });

    // Los montos congelados no se recalculan: si cambiara la tarifa, el pedido viejo conserva la suya.
    const frozen = { ...snapshot, baseFeeInCents: 100_000, totalInCents: 23_000_000 };
    expect(Quote.restore(frozen).toSnapshot()).toEqual(frozen);
  });
});

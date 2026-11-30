import { describe, expect, it } from '@jest/globals';

import {
  addToCart,
  applyShortages,
  cartCount,
  describeAdjustments,
  describeOrder,
  maxAddable,
  priceCart,
  quantityInCart,
  reconcileWithStock,
  removeLine,
  setLineQuantity,
  subtractLines,
  type CartLine,
} from '../../src/domain/cart';
import { CATURRA_NATURAL, GEISHA, PINK_BOURBON, SIDRA, makeProduct } from '../support/product-fixtures';

const PINK = PINK_BOURBON.id;
const GEISHA_ID = GEISHA.id;
const SIDRA_ID = SIDRA.id;

describe('adding to the cart', () => {
  it('caps at 5 and at the stock', () => {
    expect(addToCart([], PINK, 9, PINK_BOURBON.stock)).toEqual([{ productId: PINK, quantity: 5 }]);
    expect(addToCart([{ productId: PINK, quantity: 4 }], PINK, 2, PINK_BOURBON.stock)).toEqual([
      { productId: PINK, quantity: 5 },
    ]);
    expect(addToCart([], GEISHA_ID, 5, GEISHA.stock)).toEqual([{ productId: GEISHA_ID, quantity: 3 }]);
  });

  it('does not add sold-out coffees', () => {
    expect(addToCart([], CATURRA_NATURAL.id, 1, CATURRA_NATURAL.stock)).toEqual([]);
    expect(addToCart([{ productId: PINK, quantity: 1 }], CATURRA_NATURAL.id, 2, 0)).toEqual([
      { productId: PINK, quantity: 1 },
    ]);
  });

  it('adds to an existing line without touching the others', () => {
    const lines: CartLine[] = [
      { productId: PINK, quantity: 1 },
      { productId: SIDRA_ID, quantity: 2 },
    ];
    expect(addToCart(lines, PINK, 1, PINK_BOURBON.stock)).toEqual([
      { productId: PINK, quantity: 2 },
      { productId: SIDRA_ID, quantity: 2 },
    ]);
  });

  it('does not mutate the lines it receives', () => {
    const lines: readonly CartLine[] = Object.freeze([{ productId: PINK, quantity: 1 }]);
    expect(addToCart(lines, PINK, 1, 24)).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(lines).toEqual([{ productId: PINK, quantity: 1 }]);
  });
});

describe('maxAddable', () => {
  it('counts what is left under the stock and the cap of 5', () => {
    expect(maxAddable(24, 2)).toBe(3);
    expect(maxAddable(3, 3)).toBe(0);
    expect(maxAddable(0, 0)).toBe(0);
    expect(maxAddable(2, 4)).toBe(0);
  });
});

describe('setLineQuantity and removeLine', () => {
  const lines: CartLine[] = [
    { productId: PINK, quantity: 2 },
    { productId: SIDRA_ID, quantity: 1 },
  ];

  it('sets a quantity, creates the line when it is new and caps it', () => {
    expect(setLineQuantity(lines, PINK, 4, 24)).toEqual([
      { productId: PINK, quantity: 4 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
    expect(setLineQuantity(lines, GEISHA_ID, 5, 3)).toEqual([
      ...lines,
      { productId: GEISHA_ID, quantity: 3 },
    ]);
  });

  it('removes the line when the quantity is zero or less', () => {
    expect(setLineQuantity(lines, PINK, 0, 24)).toEqual([{ productId: SIDRA_ID, quantity: 1 }]);
    expect(setLineQuantity(lines, PINK, -1, 24)).toEqual([{ productId: SIDRA_ID, quantity: 1 }]);
    expect(removeLine(lines, SIDRA_ID)).toEqual([{ productId: PINK, quantity: 2 }]);
  });

  it('treats NaN and infinite quantities as zero', () => {
    const withoutPink = [{ productId: SIDRA_ID, quantity: 1 }];
    expect(setLineQuantity(lines, PINK, Number.NaN, 24)).toEqual(withoutPink);
    expect(setLineQuantity(lines, PINK, Number.POSITIVE_INFINITY, 24)).toEqual(withoutPink);
    expect(setLineQuantity(lines, PINK, Number.NEGATIVE_INFINITY, 24)).toEqual(withoutPink);
  });

  it('floors a quantity that is not an integer', () => {
    expect(setLineQuantity(lines, PINK, 2.9, 24)).toEqual([
      { productId: PINK, quantity: 2 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
    expect(setLineQuantity([], PINK, 0.9, 24)).toEqual([]);
  });

  it('keeps the line when what is added is not a number', () => {
    expect(addToCart(lines, PINK, Number.NaN, 24)).toEqual(lines);
    expect(addToCart(lines, PINK, 1.8, 24)).toEqual([
      { productId: PINK, quantity: 3 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
  });
});

describe('counting', () => {
  const lines: CartLine[] = [
    { productId: PINK, quantity: 2 },
    { productId: SIDRA_ID, quantity: 1 },
  ];

  it('counts the bags and finds the quantity of one coffee', () => {
    expect(cartCount(lines)).toBe(3);
    expect(cartCount([])).toBe(0);
    expect(quantityInCart(lines, PINK)).toBe(2);
    expect(quantityInCart(lines, GEISHA_ID)).toBe(0);
  });
});

describe('priceCart', () => {
  it('ignores unknown ids and prices 2 Pink Bourbon at 13 600 000 cents', () => {
    const priced = priceCart(
      [
        { productId: PINK, quantity: 2 },
        { productId: 'gone-coffee', quantity: 1 },
      ],
      [PINK_BOURBON, GEISHA],
    );
    expect(priced).toEqual([
      { productId: PINK, quantity: 2, product: PINK_BOURBON, lineTotalInCents: 13_600_000 },
    ]);
  });
});

describe('subtractLines', () => {
  it('keeps what was added after paying', () => {
    const afterPaying = subtractLines(
      [
        { productId: PINK, quantity: 3 },
        { productId: SIDRA_ID, quantity: 1 },
      ],
      [{ productId: PINK, quantity: 2 }],
    );
    expect(afterPaying).toEqual([
      { productId: PINK, quantity: 1 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
  });

  it('drops the lines that were bought in full', () => {
    expect(
      subtractLines(
        [
          { productId: PINK, quantity: 2 },
          { productId: SIDRA_ID, quantity: 1 },
        ],
        [{ productId: PINK, quantity: 2 }],
      ),
    ).toEqual([{ productId: SIDRA_ID, quantity: 1 }]);
  });
});

describe('reconcileWithStock and describeAdjustments', () => {
  const lines: CartLine[] = [
    { productId: GEISHA_ID, quantity: 3 },
    { productId: PINK, quantity: 2 },
    { productId: SIDRA_ID, quantity: 1 },
  ];
  const catalog = [{ ...GEISHA, stock: 1 }, { ...PINK_BOURBON, stock: 0 }, SIDRA];

  it('lowers each line to the stock, drops sold-out coffees and says what changed', () => {
    const { lines: next, adjusted } = reconcileWithStock(lines, catalog);
    expect(next).toEqual([
      { productId: GEISHA_ID, quantity: 1 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
    expect(adjusted).toEqual([
      { productId: GEISHA_ID, name: 'Geisha', from: 3, to: 1 },
      { productId: PINK, name: 'Pink Bourbon', from: 2, to: 0 },
    ]);
    expect(describeAdjustments(adjusted)).toBe(
      'Ajustamos tu pedido: de Geisha solo queda 1 bolsa. Pink Bourbon se agotó.',
    );
  });

  it('caps at 5 bags even when the stock is larger', () => {
    const { lines: next, adjusted } = reconcileWithStock(
      [{ productId: PINK, quantity: 7 }],
      [{ ...PINK_BOURBON, stock: 40 }],
    );
    expect(next).toEqual([{ productId: PINK, quantity: 5 }]);
    expect(adjusted).toEqual([{ productId: PINK, name: 'Pink Bourbon', from: 7, to: 5 }]);
  });

  it('drops a coffee that is no longer in the catalog', () => {
    expect(reconcileWithStock([{ productId: 'gone-coffee', quantity: 1 }], catalog)).toEqual({
      lines: [],
      adjusted: [],
    });
  });

  it('reports nothing when everything fits', () => {
    const fits: CartLine[] = [{ productId: SIDRA_ID, quantity: 2 }];
    expect(reconcileWithStock(fits, catalog)).toEqual({ lines: fits, adjusted: [] });
    expect(describeAdjustments([])).toBe('');
  });

  it('writes the plural of the bags that are left', () => {
    expect(describeAdjustments([{ productId: PINK, name: 'Pink Bourbon', from: 5, to: 3 }])).toBe(
      'Ajustamos tu pedido: de Pink Bourbon solo quedan 3 bolsas.',
    );
  });

  it('capitalizes every sentence after the first one', () => {
    expect(
      describeAdjustments([
        { productId: PINK, name: 'Pink Bourbon', from: 2, to: 0 },
        { productId: GEISHA_ID, name: 'Geisha', from: 3, to: 1 },
      ]),
    ).toBe('Ajustamos tu pedido: Pink Bourbon se agotó. De Geisha solo queda 1 bolsa.');
    expect(
      describeAdjustments([
        { productId: GEISHA_ID, name: 'Geisha', from: 3, to: 1 },
        { productId: PINK, name: 'Pink Bourbon', from: 5, to: 3 },
      ]),
    ).toBe('Ajustamos tu pedido: de Geisha solo queda 1 bolsa. De Pink Bourbon solo quedan 3 bolsas.');
  });
});

describe('applyShortages', () => {
  const lines: CartLine[] = [
    { productId: GEISHA_ID, quantity: 3 },
    { productId: PINK, quantity: 2 },
    { productId: SIDRA_ID, quantity: 1 },
  ];

  it('uses the available count of each shortage', () => {
    // El catálogo dice 3: manda lo que dijo el API.
    const { lines: next, adjusted } = applyShortages(
      lines,
      [
        { productId: GEISHA_ID, available: 1 },
        { productId: PINK, available: 0 },
      ],
      [GEISHA, PINK_BOURBON, SIDRA],
    );
    expect(next).toEqual([
      { productId: GEISHA_ID, quantity: 1 },
      { productId: SIDRA_ID, quantity: 1 },
    ]);
    expect(adjusted).toEqual([
      { productId: GEISHA_ID, name: 'Geisha', from: 3, to: 1 },
      { productId: PINK, name: 'Pink Bourbon', from: 2, to: 0 },
    ]);
  });

  it('never raises a line and leaves alone the coffees without a shortage', () => {
    const { lines: next, adjusted } = applyShortages(
      [{ productId: PINK, quantity: 2 }],
      [{ productId: PINK, available: 4 }],
      [PINK_BOURBON],
    );
    expect(next).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(adjusted).toEqual([]);
  });

  it('still lowers a coffee that is not in the catalog, named by its id', () => {
    const { lines: next, adjusted } = applyShortages(
      [{ productId: 'new-coffee', quantity: 3 }],
      [{ productId: 'new-coffee', available: 2 }],
      [],
    );
    expect(next).toEqual([{ productId: 'new-coffee', quantity: 2 }]);
    expect(adjusted).toEqual([{ productId: 'new-coffee', name: 'new-coffee', from: 3, to: 2 }]);
  });
});

describe('describeOrder', () => {
  it('names the coffee when there is one line', () => {
    expect(describeOrder(priceCart([{ productId: PINK, quantity: 2 }], [PINK_BOURBON]))).toBe(
      'Pink Bourbon, 2 bolsas',
    );
    expect(describeOrder(priceCart([{ productId: GEISHA_ID, quantity: 1 }], [GEISHA]))).toBe(
      'Geisha, 1 bolsa',
    );
  });

  it('counts the coffees and the bags when there are several', () => {
    const catalog = [PINK_BOURBON, GEISHA, SIDRA, makeProduct()];
    const priced = priceCart(
      [
        { productId: PINK, quantity: 2 },
        { productId: GEISHA_ID, quantity: 2 },
        { productId: SIDRA_ID, quantity: 1 },
      ],
      catalog,
    );
    expect(describeOrder(priced)).toBe('3 cafés, 5 bolsas');
  });
});

import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { ListProducts } from '../../../../../src/modules/catalog/application/use-cases/list-products.use-case.js';
import { aProduct, GEISHA, SIDRA } from '../../catalog.fixtures.js';

describe('ListProducts', () => {
  it('lists the catalog ordered by id', async () => {
    const repository = new InMemoryProductRepository();
    await repository.seed([aProduct({ id: SIDRA }), aProduct({ id: GEISHA }), aProduct({ id: 'castillo' })]);

    const result = await new ListProducts(repository).execute();

    expect(result.ok && result.value.map((product) => product.id)).toEqual(['castillo', GEISHA, SIDRA]);
  });

  it('answers each product as a view with its price in cents of COP', async () => {
    const repository = new InMemoryProductRepository();
    await repository.seed([aProduct({ priceInCents: 9_600_000, version: 4 })]);

    const result = await new ListProducts(repository).execute();

    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: GEISHA,
          name: 'Geisha',
          region: 'Nariño',
          origin: 'Finca La Palma, Buesaco, Nariño',
          process: 'Lavado',
          altitudeMeters: 2_100,
          notes: ['Bergamota', 'Durazno', 'Miel'],
          presentationGrams: 340,
          lot: '02',
          lotSize: 30,
          stock: 3,
          price: { amountInCents: 9_600_000, currency: 'COP' },
          palette: { color: '#f2a7b8', colorDeep: '#d47a90' },
          isNewLot: false,
          description: 'Floral y delicado.',
        },
      ],
    });
  });
});

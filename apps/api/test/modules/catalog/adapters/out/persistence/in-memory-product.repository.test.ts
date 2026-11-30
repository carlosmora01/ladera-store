import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { InMemoryUnitOfWork } from '../../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import type { Item } from '../../../../../../src/shared/infrastructure/dynamodb/table.types.js';
import { aProduct, GEISHA } from '../../../catalog.fixtures.js';
import { describeProductRepositoryContract } from './product-repository.contract.js';

describeProductRepositoryContract('InMemoryProductRepository', () => {
  const items = new Map<string, Item>();
  return Promise.resolve({
    repository: new InMemoryProductRepository(items),
    unitOfWork: new InMemoryUnitOfWork(),
    readItem: (productId) => Promise.resolve(items.get(productId)),
    putItem: (item) => {
      items.set(String(item.SK), item);
      return Promise.resolve();
    },
  });
});

describe('InMemoryProductRepository', () => {
  it('keeps its own copy of what it stores and answers', async () => {
    const repository = new InMemoryProductRepository();
    const snapshot = aProduct();
    await repository.seed([snapshot]);
    (snapshot.notes as string[]).push('changed outside');

    expect((await repository.findById(GEISHA))?.toSnapshot().notes).toEqual(['Bergamota', 'Durazno', 'Miel']);
  });
});

import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, expect, it } from '@jest/globals';

import { buildContainer, type Container } from '../../../src/composition/container.js';
import { createSeedHandler, type SeedEvent } from '../../../src/entrypoints/lambda/seed.handler.js';
import { loadAppConfig } from '../../../src/shared/infrastructure/config/load-app-config.js';
import { anOrder } from '../../modules/checkout/application/checkout.harness.js';
import {
  createTestTable,
  describeWithDynamo,
  TABLE_HOOK_TIMEOUT_MS,
  type TestTable,
} from '../../support/dynamo-table.js';
import { MemoryLogger } from '../../support/memory.logger.js';

const CREATE = JSON.parse(
  readFileSync(new URL('../../support/events/cloudformation.seed.json', import.meta.url), 'utf8'),
) as SeedEvent;

describeWithDynamo('seed handler on DynamoDB Local', () => {
  let table: TestTable;
  let container: Container;

  const stockOfGeisha = async (): Promise<number | undefined> => {
    const result = await container.catalog.getProduct.execute({ productId: 'geisha-narino' });
    return result.ok ? result.value.stock : undefined;
  };
  const productCount = async (): Promise<number> => {
    const result = await container.catalog.listProducts.execute();
    return result.ok ? result.value.length : -1;
  };

  beforeEach(async () => {
    table = await createTestTable();
    const config = loadAppConfig({
      ADAPTERS: 'aws',
      AWS_REGION: 'us-east-1',
      TABLE_NAME: table.tableName,
      DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
    });
    container = await buildContainer(config, { logger: new MemoryLogger() });
  }, TABLE_HOOK_TIMEOUT_MS);

  afterEach(async () => {
    await table.drop();
  }, TABLE_HOOK_TIMEOUT_MS);

  it('Create seeds the six coffees with SeedCatalog', async () => {
    const handler = createSeedHandler({ container: () => Promise.resolve(container) });

    expect(await handler(CREATE)).toEqual({
      PhysicalResourceId: 'ladera-store-catalog-seed',
      Data: { created: 6 },
    });
    expect(await productCount()).toBe(6);
  });

  it('Update creates what is missing and overwrites nothing', async () => {
    const handler = createSeedHandler({ container: () => Promise.resolve(container) });
    await handler(CREATE);
    await container.checkout.placeOrder.execute(anOrder());
    const stockAfterSale = await stockOfGeisha();

    expect(await handler({ ...CREATE, RequestType: 'Update' })).toEqual({
      PhysicalResourceId: 'ladera-store-catalog-seed',
      Data: { created: 0 },
    });
    expect(stockAfterSale).toBe(1);
    expect(await stockOfGeisha()).toBe(1);
  });

  it('Delete touches nothing', async () => {
    const handler = createSeedHandler({ container: () => Promise.resolve(container) });

    expect(await handler({ ...CREATE, RequestType: 'Delete' })).toEqual({
      PhysicalResourceId: 'ladera-store-catalog-seed',
      Data: { created: 0 },
    });
    expect(await productCount()).toBe(0);
  });
});

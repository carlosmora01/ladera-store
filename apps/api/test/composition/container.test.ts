import { describe, expect, it } from '@jest/globals';

import { buildContainer } from '../../src/composition/container.js';
import { JsonLogger } from '../../src/shared/adapters/out/json.logger.js';
import { loadAppConfig } from '../../src/shared/infrastructure/config/load-app-config.js';
import { describeWithDynamo, useDynamoTable } from '../support/dynamo-table.js';
import { MemoryLogger } from '../support/memory.logger.js';

const idsOf = async (container: Awaited<ReturnType<typeof buildContainer>>): Promise<string[]> => {
  const result = await container.catalog.listProducts.execute();
  return result.ok ? result.value.map((product) => product.id) : [];
};

describe('buildContainer', () => {
  it('in memory mode builds the catalog already seeded with the six coffees', async () => {
    const config = loadAppConfig({});
    const logger = new MemoryLogger();

    const container = await buildContainer(config, { logger });

    expect(container.config).toBe(config);
    expect(container.logger).toBe(logger);
    expect(await idsOf(container)).toHaveLength(6);
  });

  it('logs as JSON unless a logger is given', async () => {
    expect((await buildContainer(loadAppConfig({}))).logger).toBeInstanceOf(JsonLogger);
  });

  it('builds a fresh in-memory catalog every time', async () => {
    const first = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });
    await first.catalog.restockCatalog.execute();

    const second = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });

    expect(await idsOf(second)).toEqual(await idsOf(first));
  });
});

describeWithDynamo('buildContainer in aws mode on DynamoDB Local', () => {
  const table = useDynamoTable();

  it('builds the catalog on the configured table, which the seed fills', async () => {
    const config = loadAppConfig({
      ADAPTERS: 'aws',
      AWS_REGION: 'us-east-1',
      TABLE_NAME: table().tableName,
      DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
    });
    const container = await buildContainer(config, { logger: new MemoryLogger() });

    expect(await idsOf(container)).toEqual([]);
    expect(await container.catalog.seedCatalog.execute()).toEqual({ ok: true, value: { created: 6 } });
    expect(await idsOf(container)).toHaveLength(6);
  });
});

import { describe, expect, it } from '@jest/globals';

import { buildContainer } from '../../src/composition/container.js';
import { JsonLogger } from '../../src/shared/adapters/out/json.logger.js';
import { loadAppConfig } from '../../src/shared/infrastructure/config/load-app-config.js';
import { describeWithDynamo, useDynamoTable } from '../support/dynamo-table.js';
import { anOrder, GEISHA } from '../modules/checkout/application/checkout.harness.js';
import { FixedClock } from '../support/fixed.clock.js';
import { MemoryLogger } from '../support/memory.logger.js';
import { ScriptedPaymentGateway } from '../support/scripted-payment-gateway.js';

const stockOf = async (
  container: Awaited<ReturnType<typeof buildContainer>>,
): Promise<number | undefined> => {
  const result = await container.catalog.getProduct.execute({ productId: GEISHA });
  return result.ok ? result.value.stock : undefined;
};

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

describe('buildContainer checkout', () => {
  it('in memory mode places an order that reserves stock of the same catalog and charges the given gateway', async () => {
    const gateway = new ScriptedPaymentGateway();
    const container = await buildContainer(loadAppConfig({}), {
      logger: new MemoryLogger(),
      clock: new FixedClock(),
      paymentGateway: gateway,
    });

    const placed = await container.checkout.placeOrder.execute(anOrder());

    expect(placed).toMatchObject({
      ok: true,
      value: { replayed: false, transaction: { status: 'PENDING' } },
    });
    expect(gateway.charges).toHaveLength(1);
    expect(await stockOf(container)).toBe(1);
  });

  it('without a gateway override, orders are charged on the gateway the configuration picks', async () => {
    const container = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });

    const placed = await container.checkout.placeOrder.execute(anOrder());

    // La configuración local usa la pasarela falsa, que aprueba las tarjetas terminadas en 4242.
    expect(placed).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
    expect(await stockOf(container)).toBe(1);
  });

  it('builds a checkout of its own every time', async () => {
    const first = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });
    await first.checkout.placeOrder.execute(anOrder());

    const second = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });

    expect(await stockOf(second)).toBe(3);
  });
});

// Colocar, resolver y leer son varias idas y vueltas a DynamoDB Local; con la máquina cargada pasan de 5 s.
const DYNAMO_TEST_TIMEOUT_MS = 30_000;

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

  it(
    'places and settles an order on the same table, charged on the fake gateway, then reads it back',
    async () => {
      const config = loadAppConfig({
        ADAPTERS: 'aws',
        AWS_REGION: 'us-east-1',
        TABLE_NAME: table().tableName,
        DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
      });
      const container = await buildContainer(config, { logger: new MemoryLogger() });
      await container.catalog.restockCatalog.execute();

      const placed = await container.checkout.placeOrder.execute(anOrder());

      expect(placed).toMatchObject({ ok: true, value: { transaction: { status: 'APPROVED' } } });
      expect(await stockOf(container)).toBe(1);
      const id = placed.ok ? placed.value.transaction.id : '';
      expect(await container.checkout.getTransaction.execute({ transactionId: id })).toMatchObject({
        ok: true,
        value: { id, status: 'APPROVED', email: 'a***@example.com', delivery: { status: 'PREPARING' } },
      });
    },
    DYNAMO_TEST_TIMEOUT_MS,
  );
});

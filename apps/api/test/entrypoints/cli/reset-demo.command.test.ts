import { ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { buildContainer } from '../../../src/composition/container.js';
import type { Container } from '../../../src/composition/container.types.js';
import { runResetDemo } from '../../../src/entrypoints/cli/reset-demo.command.js';
import { productKey } from '../../../src/modules/catalog/adapters/out/persistence/catalog.keys.js';
import { CATALOG_SEED } from '../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import { loadAppConfig } from '../../../src/shared/infrastructure/config/load-app-config.js';
import { anOrder } from '../../modules/checkout/application/checkout.harness.js';
import {
  createTestTable,
  describeWithDynamo,
  TABLE_HOOK_TIMEOUT_MS,
  type TestTable,
} from '../../support/dynamo-table.js';
import { MemoryLogger } from '../../support/memory.logger.js';
import { ScriptedPaymentGateway } from '../../support/scripted-payment-gateway.js';

// La consola de quien opera: responde lo que la prueba diga y guarda lo que se imprime.
function scriptedIo(...answers: string[]) {
  const printed: string[] = [];
  const prompts: string[] = [];
  return {
    printed,
    prompts,
    io: {
      prompt: (question: string) => {
        prompts.push(question);
        return Promise.resolve(answers.shift() ?? '');
      },
      print: (line: string) => {
        printed.push(line);
      },
    },
  };
}

describe('reset-demo', () => {
  it('refuses without --stage', async () => {
    const operator = scriptedIo();

    expect(await runResetDemo([], operator.io)).toBe(2);
    expect(await runResetDemo(['--stage', 'staging'], operator.io)).toBe(2);

    expect(operator.printed.join('\n')).toContain('--stage <local|dev|prod>');
    expect(operator.prompts).toEqual([]);
  });
});

describeWithDynamo('reset-demo on DynamoDB Local', () => {
  let table: TestTable;
  let args: string[];

  const containerOn = (overrides: { pendingGateway?: boolean } = {}): Promise<Container> =>
    buildContainer(
      loadAppConfig({
        ADAPTERS: 'aws',
        AWS_REGION: 'us-east-1',
        TABLE_NAME: table.tableName,
        DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
      }),
      {
        logger: new MemoryLogger(),
        ...(overrides.pendingGateway === true ? { paymentGateway: new ScriptedPaymentGateway() } : {}),
      },
    );

  const stockOfGeisha = async (): Promise<number | undefined> => {
    const result = await (await containerOn()).catalog.getProduct.execute({ productId: 'geisha-narino' });
    return result.ok ? result.value.stock : undefined;
  };

  const partitions = async (): Promise<string[]> => {
    const { Items = [] } = await table.client.send(new ScanCommand({ TableName: table.tableName }));
    return Items.map((item) => String(item.PK)).sort();
  };

  beforeEach(async () => {
    table = await createTestTable();
    args = [
      '--stage',
      'dev',
      '--table',
      table.tableName,
      '--endpoint',
      process.env.DYNAMODB_TEST_ENDPOINT ?? '',
    ];
    await (await containerOn()).catalog.seedCatalog.execute();
  }, TABLE_HOOK_TIMEOUT_MS);

  afterEach(async () => {
    await table.drop();
  }, TABLE_HOOK_TIMEOUT_MS);

  it('refuses with pending transactions', async () => {
    await (await containerOn({ pendingGateway: true })).checkout.placeOrder.execute(anOrder());
    const operator = scriptedIo('dev');

    expect(await runResetDemo(args, operator.io)).toBe(1);

    expect(operator.printed.join('\n')).toMatch(/1 pending transaction.*--force/s);
    expect(operator.prompts).toEqual([]);
    expect(await stockOfGeisha()).toBe(1);
  });

  it('--force proceeds', async () => {
    await (await containerOn({ pendingGateway: true })).checkout.placeOrder.execute(anOrder());
    const operator = scriptedIo('dev');

    expect(await runResetDemo([...args, '--force'], operator.io)).toBe(0);

    expect(await stockOfGeisha()).toBe(3);
    expect(operator.printed.join('\n')).toContain('1 pending transaction');
  });

  it('aborts when the confirmation does not match', async () => {
    await (await containerOn()).checkout.placeOrder.execute(anOrder());
    const operator = scriptedIo('prod');

    expect(await runResetDemo(args, operator.io)).toBe(1);

    expect(operator.prompts).toEqual([`Type the stage name (dev) to reset ${table.tableName}: `]);
    expect(operator.printed.join('\n')).toContain('Aborted');
    expect(await stockOfGeisha()).toBe(1);
  });

  it('restocks', async () => {
    await (await containerOn()).checkout.placeOrder.execute(anOrder());
    const operator = scriptedIo('dev');

    expect(await runResetDemo(args, operator.io)).toBe(0);

    expect(await stockOfGeisha()).toBe(3);
    expect(operator.printed).toContain('Restocked 6 products.');
    expect((await partitions()).some((partition) => partition.startsWith('TRANSACTION#'))).toBe(true);
  });

  it('leaves every product with entityType Product, even one stored without it', async () => {
    await Promise.all(
      CATALOG_SEED.map(({ id }) =>
        table.client.send(
          new UpdateCommand({
            TableName: table.tableName,
            Key: productKey(id),
            UpdateExpression: 'REMOVE entityType',
          }),
        ),
      ),
    );

    expect(await runResetDemo(args, scriptedIo('dev').io)).toBe(0);

    const { Items = [] } = await table.client.send(new ScanCommand({ TableName: table.tableName }));
    const products = Items.filter((item) => item.PK === 'PRODUCT');
    expect(products).toHaveLength(6);
    for (const product of products) expect(product.entityType).toBe('Product');
  });

  it('--purge removes everything but products', async () => {
    const container = await containerOn();
    await container.checkout.placeOrder.execute(anOrder());
    await container.checkout.placeOrder.execute(
      anOrder({
        items: [{ productId: 'sidra-antioquia', quantity: 1 }],
        expectedTotalInCents: 8_400_000 + 1_596_000 + 290_000 + 900_000,
      }),
    );
    const before = await partitions();
    const operator = scriptedIo('dev');

    expect(await runResetDemo([...args, '--purge'], operator.io)).toBe(0);

    expect(await partitions()).toEqual(Array.from({ length: 6 }, () => 'PRODUCT'));
    const purged = before.filter((partition) => partition !== 'PRODUCT').length;
    expect(purged).toBeGreaterThan(4);
    expect(operator.printed).toContain(`Purged ${String(purged)} items (everything but the products).`);
    expect(await stockOfGeisha()).toBe(3);
  });
});

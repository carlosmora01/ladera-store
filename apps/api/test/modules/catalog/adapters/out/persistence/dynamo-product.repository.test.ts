import {
  GetCommand,
  PutCommand,
  type BatchGetCommandInput,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { describe, expect, it } from '@jest/globals';

import { CATALOG_SEED } from '../../../../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import { productKey } from '../../../../../../src/modules/catalog/adapters/out/persistence/catalog.keys.js';
import { DynamoProductRepository } from '../../../../../../src/modules/catalog/adapters/out/persistence/dynamo-product.repository.js';
import { DynamoUnitOfWork } from '../../../../../../src/shared/adapters/out/dynamo.unit-of-work.js';
import { createDocumentClient } from '../../../../../../src/shared/infrastructure/dynamodb/dynamo.client.js';
import { createTestTable, describeWithDynamo, useDynamoTable } from '../../../../../support/dynamo-table.js';
import { CATURRA, GEISHA, SIDRA } from '../../../catalog.fixtures.js';
import { describeProductRepositoryContract } from './product-repository.contract.js';

type BatchGetReply = (
  input: BatchGetCommandInput,
  send: (input: BatchGetCommandInput) => Promise<unknown>,
) => Promise<unknown>;

// Intercepta los BatchGetItem del cliente; `send` deja seguir la petición (quizás cambiada) a DynamoDB.
function interceptBatchGets(client: DynamoDBDocumentClient, reply: BatchGetReply): { calls: number } {
  const counter = { calls: 0 };
  client.middlewareStack.add(
    (next, context) => async (args) => {
      if (context.commandName !== 'BatchGetItemCommand') return next(args);
      counter.calls += 1;
      const output = await reply(args.input as BatchGetCommandInput, async (input) => {
        const result = await next({ ...args, input });
        return result.output;
      });
      return { output: output as never, response: {} };
    },
    { step: 'initialize', name: 'batch-get-interceptor', priority: 'high' },
  );
  return counter;
}

describeWithDynamo('DynamoProductRepository on DynamoDB Local', () => {
  const table = useDynamoTable();

  // Una tabla por prueba: todos los productos viven en la misma partición.
  describeProductRepositoryContract('DynamoProductRepository', async () => {
    const testTable = await createTestTable();
    const { client, tableName } = testTable;
    return {
      repository: new DynamoProductRepository(client, tableName),
      unitOfWork: new DynamoUnitOfWork(client, tableName),
      readItem: async (productId) => {
        const { Item } = await client.send(
          new GetCommand({ TableName: tableName, Key: productKey(productId), ConsistentRead: true }),
        );
        return Item;
      },
      putItem: async (item) => {
        await client.send(new PutCommand({ TableName: tableName, Item: item }));
      },
      dispose: () => testTable.drop(),
    };
  });

  it('retries the keys that BatchGetItem leaves unprocessed', async () => {
    const { client, tableName } = table();
    const repository = new DynamoProductRepository(client, tableName);
    await repository.seed(CATALOG_SEED);
    // La primera vez DynamoDB solo atiende la primera llave y devuelve el resto como no procesado.
    const counter = interceptBatchGets(client, async (input, send) => {
      const keys = input.RequestItems?.[tableName]?.Keys ?? [];
      if (counter.calls > 1 || keys.length < 2) return send(input);
      const output = (await send({ RequestItems: { [tableName]: { Keys: keys.slice(0, 1) } } })) as object;
      const rest = keys.slice(1);
      return { ...output, UnprocessedKeys: { [tableName]: { Keys: rest } } };
    });

    const found = await repository.findByIds([GEISHA, SIDRA, CATURRA]);

    expect(found.map((product) => product.id).sort()).toEqual([CATURRA, GEISHA, SIDRA]);
    expect(counter.calls).toBe(2);
    client.middlewareStack.remove('batch-get-interceptor');
  });
});

describe('DynamoProductRepository', () => {
  it('gives up with an exception when BatchGetItem keeps leaving keys unprocessed', async () => {
    const client = createDocumentClient({ region: 'us-east-1', endpoint: 'http://127.0.0.1:8000' });
    // Nada sale a la red: el interceptor responde que no procesó ninguna llave.
    const counter = interceptBatchGets(client, (input) =>
      Promise.resolve({ Responses: {}, UnprocessedKeys: input.RequestItems, $metadata: {} }),
    );

    await expect(new DynamoProductRepository(client, 'products').findByIds([GEISHA])).rejects.toThrow(
      'unprocessed',
    );
    expect(counter.calls).toBe(5);
    client.destroy();
  });
});

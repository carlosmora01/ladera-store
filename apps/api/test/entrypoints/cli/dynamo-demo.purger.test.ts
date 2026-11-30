import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DynamoDemoPurger } from '../../../src/entrypoints/cli/dynamo-demo.purger.js';
import { createDocumentClient } from '../../../src/shared/infrastructure/dynamodb/dynamo.client.js';

type Input = Record<string, unknown>;
type Reply = (commandName: string, input: Input) => unknown;

// Nada sale a la red: un middleware del SDK responde por DynamoDB y guarda lo que se le pidió.
function answering(client: DynamoDBDocumentClient, reply: Reply): { name: string; input: Input }[] {
  const calls: { name: string; input: Input }[] = [];
  client.middlewareStack.add(
    (_next, context) => (args) => {
      const input = args.input as Input;
      const name = context.commandName ?? '';
      calls.push({ name, input });
      return Promise.resolve({
        output: { ...(reply(name, input) as object), $metadata: {} } as never,
        response: {},
      });
    },
    { step: 'initialize', name: 'dynamo-answer', priority: 'high' },
  );
  return calls;
}

const item = (pk: string, index: number) => ({ PK: pk, SK: `SK-${String(index)}` });
const requestsIn = (input: Input): unknown[] =>
  (input.RequestItems as Record<string, unknown[]> | undefined)?.demo ?? [];

describe('DynamoDemoPurger', () => {
  let client: DynamoDBDocumentClient;

  beforeEach(() => {
    client = createDocumentClient({ region: 'us-east-1', endpoint: 'http://127.0.0.1:8000' });
  });

  afterEach(() => {
    client.destroy();
  });

  it('deletes everything but the products in batches of 25, retrying what DynamoDB leaves unprocessed', async () => {
    const firstPage = [
      ...Array.from({ length: 5 }, (_, index) => item('PRODUCT', index)),
      ...Array.from({ length: 25 }, (_, index) => item(`TRANSACTION#${String(index)}`, index)),
    ];
    const secondPage = Array.from({ length: 10 }, (_, index) => item(`CUSTOMER#${String(index)}`, index));
    let writes = 0;
    const calls = answering(client, (name, input) => {
      if (name === 'ScanCommand')
        return input.ExclusiveStartKey === undefined
          ? { Items: firstPage, LastEvaluatedKey: { PK: 'TRANSACTION#24', SK: 'SK-24' } }
          : { Items: secondPage };
      writes += 1;
      // La primera escritura deja dos borrados sin procesar.
      return writes === 1 ? { UnprocessedItems: { demo: requestsIn(input).slice(0, 2) } } : {};
    });

    expect(await new DynamoDemoPurger(client, 'demo').purge()).toBe(35);

    const batches = calls
      .filter((call) => call.name === 'BatchWriteItemCommand')
      .map((call) => requestsIn(call.input));
    expect(batches.map((batch) => batch.length)).toEqual([25, 2, 10]);
    expect(JSON.stringify(batches)).not.toContain('"PRODUCT"');
    expect(calls.find((call) => call.name === 'ScanCommand')?.input).toMatchObject({
      TableName: 'demo',
    });
  });

  it('gives up with an exception when DynamoDB keeps leaving deletes unprocessed', async () => {
    answering(client, (name, input) =>
      name === 'ScanCommand'
        ? { Items: [item('TRANSACTION#1', 1)] }
        : { UnprocessedItems: { demo: requestsIn(input) } },
    );

    await expect(new DynamoDemoPurger(client, 'demo').purge()).rejects.toThrow('unprocessed');
  });

  it('counts the pending transactions on every page of the PENDING index', async () => {
    const calls = answering(client, (_name, input) =>
      input.ExclusiveStartKey === undefined
        ? { Count: 3, LastEvaluatedKey: { GSI1PK: 'PENDING' } }
        : { Count: 2 },
    );

    expect(await new DynamoDemoPurger(client, 'demo').countPending()).toBe(5);

    expect(calls[0]?.input).toMatchObject({
      TableName: 'demo',
      IndexName: 'GSI1',
      ExpressionAttributeValues: { ':pending': 'PENDING' },
      Select: 'COUNT',
    });
  });
});

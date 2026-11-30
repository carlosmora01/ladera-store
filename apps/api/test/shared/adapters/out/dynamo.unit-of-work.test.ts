import { GetCommand, PutCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import {
  DynamoUnitOfWork,
  asDynamoBatch,
  type DynamoWriteBatch,
} from '../../../../src/shared/adapters/out/dynamo.unit-of-work.js';
import { InMemoryUnitOfWork } from '../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { createDocumentClient } from '../../../../src/shared/infrastructure/dynamodb/dynamo.client.js';
import { describeWithDynamo, useDynamoTable, type DynamoTable } from '../../../support/dynamo-table.js';
import {
  cancellation,
  interceptTransactWrites,
  transactionConflict,
  type TransactWriteInterceptor,
} from '../../../support/transact-write-interceptor.js';
import { describeUnitOfWorkContract, type UnitOfWorkFixture } from './unit-of-work.contract.js';

const counterKey = (id: string) => ({ PK: `COUNTER#${id}`, SK: 'COUNTER' });
const recordKey = (id: string) => ({ PK: `RECORD#${id}`, SK: 'RECORD' });

// `value` es palabra reservada de DynamoDB: va con marcador.
function stageTake(batch: DynamoWriteBatch, counterId: string, amount: number, tag: string): void {
  const placeholders = { names: { '#value': 'value' }, values: { ':amount': amount } };
  batch.update(
    counterKey(counterId),
    { expression: 'SET #value = #value - :amount', ...placeholders },
    { condition: { expression: '#value >= :amount', ...placeholders }, tag },
  );
}

async function readAttribute(
  table: DynamoTable,
  key: Record<string, string>,
  name: string,
): Promise<unknown> {
  const { Item } = await table.client.send(
    new GetCommand({ TableName: table.tableName, Key: key, ConsistentRead: true }),
  );
  return Item?.[name] ?? null;
}

// El primer intento de cada lote choca con TransactionConflict; los reintentos llegan a DynamoDB Local.
async function underContention<T>(client: DynamoDBDocumentClient, work: () => Promise<T>): Promise<T> {
  const attempts = new Map<string, number>();
  const interceptor = interceptTransactWrites(client, (input) => {
    const fingerprint = JSON.stringify(input.TransactItems);
    const previous = attempts.get(fingerprint) ?? 0;
    attempts.set(fingerprint, previous + 1);
    return previous === 0 ? transactionConflict(input.TransactItems?.length ?? 1) : 'send';
  });
  try {
    const result = await work();
    // Cada lote se reintentó después de su choque.
    expect(attempts.size).toBeGreaterThan(1);
    for (const count of attempts.values()) expect(count).toBeGreaterThanOrEqual(2);
    return result;
  } finally {
    interceptor.remove();
  }
}

function dynamoFixture(table: DynamoTable): UnitOfWorkFixture {
  const { client, tableName } = table;
  const put = async (item: Record<string, unknown>): Promise<void> => {
    await client.send(new PutCommand({ TableName: tableName, Item: item }));
  };

  return {
    unitOfWork: new DynamoUnitOfWork(client, tableName),
    putCounter: (id, value) => put({ ...counterKey(id), value }),
    readCounter: async (id) => {
      const value = await readAttribute(table, counterKey(id), 'value');
      return typeof value === 'number' ? value : null;
    },
    putRecord: (id, name) => put({ ...recordKey(id), name }),
    readRecord: async (id) => {
      const name = await readAttribute(table, recordKey(id), 'name');
      return typeof name === 'string' ? name : null;
    },
    stageTake: (batch, counterId, amount, tag) => {
      stageTake(asDynamoBatch(batch), counterId, amount, tag);
    },
    stageCreate: (batch, recordId, name, tag) => {
      asDynamoBatch(batch).put(
        { ...recordKey(recordId), name },
        { condition: { expression: 'attribute_not_exists(PK)' }, tag },
      );
    },
    underContention: (work) => underContention(client, work),
  };
}

describeWithDynamo('DynamoUnitOfWork on DynamoDB Local', () => {
  const table = useDynamoTable();

  describeUnitOfWorkContract('DynamoUnitOfWork', () => dynamoFixture(table()));
});

// Sin DynamoDB: el interceptor responde antes de que la petición salga.
describe('DynamoUnitOfWork', () => {
  let client: DynamoDBDocumentClient;
  let waits: number[];
  let randoms: number[];

  const unitOfWork = (): DynamoUnitOfWork =>
    new DynamoUnitOfWork(client, 'orders', {
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      random: () => randoms.shift() ?? 0.5,
    });
  const begin = (): DynamoWriteBatch => asDynamoBatch(unitOfWork().begin());
  const intercept = (reply: Parameters<typeof interceptTransactWrites>[1]): TransactWriteInterceptor =>
    interceptTransactWrites(client, reply);

  beforeEach(() => {
    client = createDocumentClient({ region: 'us-east-1', endpoint: 'http://127.0.0.1:8000' });
    waits = [];
    randoms = [];
  });

  afterEach(() => {
    client.destroy();
  });

  it('refuses two writes on the same key in one batch', () => {
    const sent = intercept(() => 'succeed');
    const batch = begin();
    batch.put({ ...counterKey('a'), value: 1 }, { tag: 'first' });

    expect(() => {
      stageTake(batch, 'a', 1, 'second');
    }).toThrow('same key');
    expect(() => {
      batch.delete(counterKey('a'));
    }).toThrow('same key');
    expect(sent.calls).toHaveLength(0);
  });

  it('refuses more than 100 writes', () => {
    const sent = intercept(() => 'succeed');
    const batch = begin();
    for (let index = 0; index < 100; index += 1) batch.put({ ...recordKey(String(index)), name: 'r' });

    expect(() => {
      batch.put({ ...recordKey('100'), name: 'r' });
    }).toThrow('at most 100 writes');
    expect(sent.calls).toHaveLength(0);
  });

  it('sends one TransactWriteItems with every write, its condition and ALL_OLD on failure', async () => {
    const sent = intercept(() => 'succeed');
    const batch = begin();
    batch.put(
      { ...recordKey('r'), name: 'new' },
      { condition: { expression: 'attribute_not_exists(PK)' }, tag: 'r' },
    );
    stageTake(batch, 'c', 2, 'stock');
    batch.delete(recordKey('old'));
    batch.conditionCheck(counterKey('d'), { expression: 'attribute_exists(PK)' }, 'exists');

    expect(await batch.commit()).toEqual({ ok: true, value: undefined });
    expect(sent.calls).toEqual([
      {
        TransactItems: [
          {
            Put: {
              TableName: 'orders',
              Item: { ...recordKey('r'), name: 'new' },
              ConditionExpression: 'attribute_not_exists(PK)',
              ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
            },
          },
          {
            Update: {
              TableName: 'orders',
              Key: counterKey('c'),
              UpdateExpression: 'SET #value = #value - :amount',
              ConditionExpression: '#value >= :amount',
              ExpressionAttributeNames: { '#value': 'value' },
              ExpressionAttributeValues: { ':amount': 2 },
              ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
            },
          },
          { Delete: { TableName: 'orders', Key: recordKey('old') } },
          {
            ConditionCheck: {
              TableName: 'orders',
              Key: counterKey('d'),
              ConditionExpression: 'attribute_exists(PK)',
              ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
            },
          },
        ],
      },
    ]);
  });

  it('retries a TransactionConflict after a random wait from 20 to 120 ms', async () => {
    const sent = intercept(() => (sent.calls.length < 3 ? transactionConflict(1) : 'succeed'));
    randoms = [0, 0.999_999];
    const batch = begin();
    stageTake(batch, 'c', 1, 'stock');

    expect(await batch.commit()).toEqual({ ok: true, value: undefined });
    expect(sent.calls).toHaveLength(3);
    expect(waits).toEqual([20, 120]);
  });

  it('gives up with an exception when the TransactionConflict persists after 3 retries', async () => {
    const sent = intercept(() => transactionConflict(1));
    const batch = begin();
    stageTake(batch, 'c', 1, 'stock');

    await expect(batch.commit()).rejects.toThrow('TransactionConflict after 3 retries');
    expect(sent.calls).toHaveLength(4);
    expect(waits).toHaveLength(3);
  });

  it('never retries a ConditionalCheckFailed and reports the item DynamoDB returned', async () => {
    const sent = intercept(() =>
      cancellation([
        { Code: 'None' },
        {
          Code: 'ConditionalCheckFailed',
          Item: { PK: { S: 'COUNTER#c' }, SK: { S: 'COUNTER' }, value: { N: '0' } },
        },
        { Code: 'TransactionConflict' },
      ]),
    );
    const batch = begin();
    batch.put({ ...recordKey('r'), name: 'new' });
    stageTake(batch, 'c', 1, 'stock');
    stageTake(batch, 'd', 1, 'other');

    expect(await batch.commit()).toEqual({
      ok: false,
      error: { conflicts: [{ tag: 'stock', current: { PK: 'COUNTER#c', SK: 'COUNTER', value: 0 } }] },
    });
    expect(sent.calls).toHaveLength(1);
    expect(waits).toHaveLength(0);
  });

  it('throws when DynamoDB cancels the transaction for another reason', async () => {
    const sent = intercept(() => cancellation([{ Code: 'ValidationError' }]));
    const batch = begin();
    stageTake(batch, 'c', 1, 'stock');

    await expect(batch.commit()).rejects.toThrow('DynamoDB cancelled the transaction (ValidationError)');
    expect(sent.calls).toHaveLength(1);
  });

  it('lets any other failure through untouched', async () => {
    const failure = new Error('socket hang up');
    intercept(() => failure);
    const batch = begin();
    stageTake(batch, 'c', 1, 'stock');

    await expect(batch.commit()).rejects.toBe(failure);
  });

  it('needs a tag on every conditional write', () => {
    const batch = begin();

    expect(() => {
      batch.put({ ...recordKey('r') }, { condition: { expression: 'attribute_not_exists(PK)' } });
    }).toThrow('needs a tag');
  });

  it('refuses a placeholder that means different things in the update and in the condition', () => {
    const batch = begin();

    expect(() => {
      batch.update(
        counterKey('c'),
        { expression: 'SET #value = :amount', names: { '#value': 'value' }, values: { ':amount': 1 } },
        { condition: { expression: '#value >= :amount', values: { ':amount': 2 } }, tag: 'stock' },
      );
    }).toThrow(':amount');
  });

  it('refuses an item without a string PK and SK', () => {
    expect(() => {
      begin().put({ PK: 'RECORD#r' });
    }).toThrow('PK and SK');
  });

  it('refuses to stage once commit was called, even before it settles', async () => {
    intercept(() => 'succeed');
    const batch = begin();
    stageTake(batch, 'c', 1, 'stock');
    const committing = batch.commit();

    expect(() => {
      stageTake(batch, 'd', 1, 'late');
    }).toThrow('already committed');
    await committing;
  });

  it('sends only PK and SK as the key, whatever else the key object carries', async () => {
    const sent = intercept(() => 'succeed');
    const batch = begin();
    const itemAsKey = { ...counterKey('c'), value: 3 };
    batch.delete(itemAsKey);

    await batch.commit();

    expect(sent.calls[0]?.TransactItems?.[0]?.Delete?.Key).toEqual(counterKey('c'));
  });

  it('asDynamoBatch refuses a batch from another unit of work', () => {
    expect(() => asDynamoBatch(new InMemoryUnitOfWork().begin())).toThrow('Expected a DynamoDB write batch');
  });
});

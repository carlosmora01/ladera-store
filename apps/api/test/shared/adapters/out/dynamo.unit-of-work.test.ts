import { GetCommand, PutCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { expect } from '@jest/globals';

import { DynamoUnitOfWork } from '../../../../src/shared/adapters/out/dynamo.unit-of-work.js';
import { asDynamoBatch } from '../../../../src/shared/adapters/out/dynamo-write-batch.cast.js';
import { describeWithDynamo, useDynamoTable, type DynamoTable } from '../../../support/dynamo-table.js';
import { interceptTransactWrites, transactionConflict } from '../../../support/transact-write-interceptor.js';
import { counterKey, recordKey, stageTake } from './dynamo.unit-of-work.keys.js';
import { describeUnitOfWorkContract, type UnitOfWorkFixture } from './unit-of-work.contract.js';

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

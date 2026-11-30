import { randomUUID } from 'node:crypto';

import { CreateTableCommand, DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe } from '@jest/globals';

import { createDocumentClient } from '../../src/shared/infrastructure/dynamodb/dynamo.client.js';
import { createTableInput } from '../../src/shared/infrastructure/dynamodb/table.js';

// Lo define `dynamodb-local.ts`; sin Docker en local no existe y estas suites se saltan.
const endpoint = process.env.DYNAMODB_TEST_ENDPOINT;

/** `describe` para las suites que necesitan DynamoDB Local. */
export const describeWithDynamo = endpoint === undefined ? describe.skip : describe;

const TABLE_HOOK_TIMEOUT_MS = 30_000;

export interface DynamoTable {
  readonly client: DynamoDBDocumentClient;
  readonly tableName: string;
}

/** Una tabla con nombre aleatorio para la suite: se crea antes de la primera prueba y se borra al final. */
export function useDynamoTable(): () => DynamoTable {
  let table: DynamoTable | undefined;

  beforeAll(async () => {
    if (endpoint === undefined) throw new Error('DYNAMODB_TEST_ENDPOINT is not set: use describeWithDynamo.');
    const client = createDocumentClient({ region: 'us-east-1', endpoint });
    const tableName = `ladera-test-${randomUUID()}`;
    await client.send(new CreateTableCommand(createTableInput(tableName)));
    table = { client, tableName };
  }, TABLE_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    if (table === undefined) return;
    await table.client.send(new DeleteTableCommand({ TableName: table.tableName }));
    table.client.destroy();
  }, TABLE_HOOK_TIMEOUT_MS);

  return () => {
    if (table === undefined)
      throw new Error('The test table does not exist yet: it is created in beforeAll.');
    return table;
  };
}

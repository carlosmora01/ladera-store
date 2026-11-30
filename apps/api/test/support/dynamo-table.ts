import { randomUUID } from 'node:crypto';

import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  ResourceInUseException,
  ResourceNotFoundException,
} from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe } from '@jest/globals';

import { createDocumentClient } from '../../src/shared/infrastructure/dynamodb/dynamo.client.js';
import { createTableInput } from '../../src/shared/infrastructure/dynamodb/table.js';

// Lo define `dynamodb-local.ts`; sin Docker en local no existe y estas suites se saltan.
const endpoint = process.env.DYNAMODB_TEST_ENDPOINT;

/** `describe` para las suites que necesitan DynamoDB Local. */
export const describeWithDynamo = endpoint === undefined ? describe.skip : describe;

const REGION = 'us-east-1';
// Crear y borrar tablas puede tardar más que los tiempos límite del cliente del API.
const ADMIN_TIMEOUTS = {
  connectionTimeout: 5_000,
  requestTimeout: 10_000,
  throwOnRequestTimeout: true,
} as const;
export const TABLE_HOOK_TIMEOUT_MS = 45_000;

export interface DynamoTable {
  readonly client: DynamoDBDocumentClient;
  readonly tableName: string;
}

export interface TestTable extends DynamoTable {
  /** Borra la tabla y cierra sus clientes. */
  drop(): Promise<void>;
}

/** Una tabla con nombre aleatorio y el cliente del API para usarla. */
export async function createTestTable(): Promise<TestTable> {
  if (endpoint === undefined) throw new Error('DYNAMODB_TEST_ENDPOINT is not set: use describeWithDynamo.');
  const admin = new DynamoDBClient({
    region: REGION,
    endpoint,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    maxAttempts: 3,
    requestHandler: ADMIN_TIMEOUTS,
  });
  const client = createDocumentClient({ region: REGION, endpoint });
  const tableName = `ladera-test-${randomUUID()}`;
  const close = (): void => {
    client.destroy();
    admin.destroy();
  };

  try {
    await admin.send(new CreateTableCommand(createTableInput(tableName)));
  } catch (error) {
    // Un reenvío del SDK tras una respuesta lenta encuentra la tabla ya creada.
    if (!(error instanceof ResourceInUseException)) {
      close();
      throw error;
    }
  }

  const drop = async (): Promise<void> => {
    try {
      await admin.send(new DeleteTableCommand({ TableName: tableName }));
    } catch (error) {
      if (!(error instanceof ResourceNotFoundException)) throw error;
    } finally {
      close();
    }
  };
  return { client, tableName, drop };
}

/** Una tabla propia de la suite: se crea antes de la primera prueba y se borra al final. */
export function useDynamoTable(): () => DynamoTable {
  let table: TestTable | undefined;

  beforeAll(async () => {
    table = await createTestTable();
  }, TABLE_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await table?.drop();
  }, TABLE_HOOK_TIMEOUT_MS);

  return () => {
    if (table === undefined)
      throw new Error('The test table does not exist yet: it is created in beforeAll.');
    return table;
  };
}

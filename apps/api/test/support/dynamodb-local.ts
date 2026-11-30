// globalSetup y globalTeardown de Jest: la primera llamada arranca DynamoDB Local y la segunda lo apaga.
// Jest lo carga como CommonJS: no puede importar nada de `src`.
import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  TransactWriteItemsCommand,
} from '@aws-sdk/client-dynamodb';
import { GenericContainer, getContainerRuntimeClient, type StartedTestContainer } from 'testcontainers';

const IMAGE = 'amazon/dynamodb-local:3.3.2';
const PORT = 8000;
const WARM_UP_TABLE = 'warm-up';

interface DynamoDbLocalState {
  readonly container: StartedTestContainer | undefined;
}

// Las dos llamadas corren en el mismo proceso: el estado viaja en globalThis.
const STATE = Symbol.for('ladera-store.dynamodb-local');
const holder = globalThis as typeof globalThis & { [STATE]?: DynamoDbLocalState };

async function dockerIsAvailable(): Promise<boolean> {
  try {
    await getContainerRuntimeClient();
    return true;
  } catch {
    return false;
  }
}

async function start(): Promise<StartedTestContainer | undefined> {
  // Un endpoint ya definido se usa tal cual.
  if (process.env.DYNAMODB_TEST_ENDPOINT) return undefined;

  if (!(await dockerIsAvailable())) {
    if (process.env.CI === 'true')
      throw new Error('Docker is required in CI to run the DynamoDB Local suites.');
    console.warn(
      '\n[dynamodb-local] Docker is not available: the DynamoDB suites are SKIPPED. Start Docker to run them.\n',
    );
    return undefined;
  }

  const container = await new GenericContainer(IMAGE)
    .withCommand(['-jar', 'DynamoDBLocal.jar', '-inMemory', '-sharedDb'])
    .withExposedPorts(PORT)
    .start();
  const endpoint = `http://${container.getHost()}:${String(container.getMappedPort(PORT))}`;
  await warmUp(endpoint);
  process.env.DYNAMODB_TEST_ENDPOINT = endpoint;
  return container;
}

// La primera tabla y la primera transacción de DynamoDB Local tardan segundos: se pagan aquí, una vez.
async function warmUp(endpoint: string): Promise<void> {
  const client = new DynamoDBClient({
    region: 'us-east-1',
    endpoint,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  try {
    await client.send(
      new CreateTableCommand({
        TableName: WARM_UP_TABLE,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [{ AttributeName: 'PK', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'PK', KeyType: 'HASH' }],
      }),
    );
    await client.send(
      new TransactWriteItemsCommand({
        TransactItems: [{ Put: { TableName: WARM_UP_TABLE, Item: { PK: { S: 'warm-up' } } } }],
      }),
    );
    await client.send(new DeleteTableCommand({ TableName: WARM_UP_TABLE }));
  } finally {
    client.destroy();
  }
}

export default async function dynamoDbLocal(): Promise<void> {
  const state = holder[STATE];
  if (state === undefined) {
    holder[STATE] = { container: await start() };
    return;
  }
  holder[STATE] = undefined;
  await state.container?.stop();
}

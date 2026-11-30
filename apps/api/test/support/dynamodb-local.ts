// globalSetup de Jest: arranca DynamoDB Local; lo apaga dynamodb-local.teardown.ts.
// Jest lo carga como CommonJS: no puede importar nada de `src`.
import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  ResourceInUseException,
  ResourceNotFoundException,
  TransactWriteItemsCommand,
} from '@aws-sdk/client-dynamodb';
import { GenericContainer, getContainerRuntimeClient, type StartedTestContainer } from 'testcontainers';

const IMAGE = 'amazon/dynamodb-local:3.3.2';
const PORT = 8000;
const WARM_UP_TABLE = 'warm-up';

export interface DynamoDbLocalState {
  readonly container: StartedTestContainer | undefined;
  /** Si esta corrida definió DYNAMODB_TEST_ENDPOINT (y por eso la borra al apagar). */
  readonly setEndpoint: boolean;
}

// globalSetup y globalTeardown corren en el mismo proceso: el estado viaja en globalThis.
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

async function start(): Promise<DynamoDbLocalState> {
  // Un endpoint ya definido se usa tal cual.
  if (process.env.DYNAMODB_TEST_ENDPOINT) return { container: undefined, setEndpoint: false };

  if (!(await dockerIsAvailable())) {
    if (process.env.CI === 'true')
      throw new Error('Docker is required in CI to run the DynamoDB Local suites.');
    console.warn(
      '\n[dynamodb-local] Docker is not available: the DynamoDB suites are SKIPPED. Start Docker to run them.\n',
    );
    return { container: undefined, setEndpoint: false };
  }

  const container = await new GenericContainer(IMAGE)
    .withCommand(['-jar', 'DynamoDBLocal.jar', '-inMemory', '-sharedDb'])
    .withExposedPorts(PORT)
    .start();
  const endpoint = `http://${container.getHost()}:${String(container.getMappedPort(PORT))}`;
  try {
    await warmUp(endpoint);
  } catch (error) {
    await container.stop();
    throw error;
  }
  process.env.DYNAMODB_TEST_ENDPOINT = endpoint;
  return { container, setEndpoint: true };
}

// Los reenvíos del SDK tras una respuesta lenta pueden encontrar la tabla ya creada o ya borrada.
async function ignoring(error: new (...args: never[]) => Error, send: () => Promise<unknown>): Promise<void> {
  try {
    await send();
  } catch (caught) {
    if (!(caught instanceof error)) throw caught;
  }
}

// La primera tabla y la primera transacción de DynamoDB Local tardan segundos: se pagan aquí, una vez.
async function warmUp(endpoint: string): Promise<void> {
  // Tiempos límite cortos: un DynamoDB Local colgado falla en segundos, no cuelga la corrida.
  const client = new DynamoDBClient({
    region: 'us-east-1',
    endpoint,
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    maxAttempts: 3,
    requestHandler: { connectionTimeout: 2_000, requestTimeout: 10_000, throwOnRequestTimeout: true },
  });
  try {
    await ignoring(ResourceInUseException, () =>
      client.send(
        new CreateTableCommand({
          TableName: WARM_UP_TABLE,
          BillingMode: 'PAY_PER_REQUEST',
          AttributeDefinitions: [{ AttributeName: 'PK', AttributeType: 'S' }],
          KeySchema: [{ AttributeName: 'PK', KeyType: 'HASH' }],
        }),
      ),
    );
    await client.send(
      new TransactWriteItemsCommand({
        TransactItems: [{ Put: { TableName: WARM_UP_TABLE, Item: { PK: { S: 'warm-up' } } } }],
      }),
    );
    await ignoring(ResourceNotFoundException, () =>
      client.send(new DeleteTableCommand({ TableName: WARM_UP_TABLE })),
    );
  } finally {
    client.destroy();
  }
}

export default async function startDynamoDbLocal(): Promise<void> {
  if (holder[STATE] !== undefined) return;
  holder[STATE] = await start();
}

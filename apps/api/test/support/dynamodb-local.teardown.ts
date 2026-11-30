// globalTeardown de Jest: apaga lo que arrancó dynamodb-local.ts; nunca arranca nada. Jest puede llamarlo
// dos veces (con --bail), así que la segunda no hace nada.
import type { DynamoDbLocalState } from './dynamodb-local.js';

// La misma llave que usa dynamodb-local.ts (no se puede importar: Jest carga estos archivos como CommonJS).
const STATE = Symbol.for('ladera-store.dynamodb-local');
const holder = globalThis as typeof globalThis & { [STATE]?: DynamoDbLocalState };

export default async function stopDynamoDbLocal(): Promise<void> {
  const state = holder[STATE];
  if (state === undefined) return;
  holder[STATE] = undefined;
  if (state.setEndpoint) delete process.env.DYNAMODB_TEST_ENDPOINT;
  await state.container?.stop();
}

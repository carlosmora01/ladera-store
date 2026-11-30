import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { StartedTestContainer } from 'testcontainers';

import startDynamoDbLocal, { type DynamoDbLocalState } from './dynamodb-local.js';
import stopDynamoDbLocal from './dynamodb-local.teardown.js';

const STATE = Symbol.for('ladera-store.dynamodb-local');
const holder = globalThis as typeof globalThis & { [STATE]?: DynamoDbLocalState };

describe('the DynamoDB Local global hooks', () => {
  let savedEndpoint: string | undefined;
  let stops: number;
  const fakeContainer = { stop: () => Promise.resolve((stops += 1)) } as unknown as StartedTestContainer;

  beforeEach(() => {
    savedEndpoint = process.env.DYNAMODB_TEST_ENDPOINT;
    stops = 0;
  });

  afterEach(() => {
    holder[STATE] = undefined;
    process.env.DYNAMODB_TEST_ENDPOINT = savedEndpoint;
  });

  it('teardown stops the container once and forgets the endpoint it set, even when called twice', async () => {
    holder[STATE] = { container: fakeContainer, setEndpoint: true };
    process.env.DYNAMODB_TEST_ENDPOINT = 'http://127.0.0.1:1';

    await stopDynamoDbLocal();
    await stopDynamoDbLocal();

    expect(stops).toBe(1);
    expect(process.env.DYNAMODB_TEST_ENDPOINT).toBeUndefined();
  });

  it('teardown keeps an endpoint that this run did not set', async () => {
    holder[STATE] = { container: undefined, setEndpoint: false };
    process.env.DYNAMODB_TEST_ENDPOINT = 'http://127.0.0.1:1';

    await stopDynamoDbLocal();

    expect(process.env.DYNAMODB_TEST_ENDPOINT).toBe('http://127.0.0.1:1');
  });

  it('setup uses an endpoint that is already set and starts nothing', async () => {
    process.env.DYNAMODB_TEST_ENDPOINT = 'http://127.0.0.1:1';

    await startDynamoDbLocal();

    expect(holder[STATE]).toEqual({ container: undefined, setEndpoint: false });
  });

  it('setup leaves a running setup alone', async () => {
    const running = { container: fakeContainer, setEndpoint: true };
    holder[STATE] = running;

    await startDynamoDbLocal();

    expect(holder[STATE]).toBe(running);
  });
});

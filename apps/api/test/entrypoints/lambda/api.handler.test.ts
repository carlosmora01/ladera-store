import { readFileSync } from 'node:fs';

import { SSMClient, type GetParameterCommandInput } from '@aws-sdk/client-ssm';
import { describe, expect, it } from '@jest/globals';
import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';

import { buildContainer } from '../../../src/composition/container.js';
import { createApiHandler } from '../../../src/entrypoints/lambda/api.handler.js';
import { loadAppConfig } from '../../../src/shared/infrastructure/config/load-app-config.js';
import { MemoryLogger } from '../../support/memory.logger.js';

const HEALTH = JSON.parse(
  readFileSync(new URL('../../support/events/api-gateway-v2.health.json', import.meta.url), 'utf8'),
) as APIGatewayProxyEventV2;

const CONTEXT = { awsRequestId: 'request-1', functionName: 'ladera-store-test-api' } as Context;

const memoryContainer = (env: Record<string, string> = {}) =>
  buildContainer(loadAppConfig(env), { logger: new MemoryLogger() });

// Un SSMClient que no sale a la red: responde el parámetro que se le pida.
function ssmAnswering(value: string | undefined): { client: SSMClient; names: string[] } {
  const names: string[] = [];
  const client = new SSMClient({
    region: 'us-east-1',
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  client.middlewareStack.add(
    () => (args) => {
      const input = args.input as GetParameterCommandInput;
      names.push(`${String(input.Name)}:${String(input.WithDecryption)}`);
      const output = value === undefined ? {} : { Parameter: { Name: input.Name, Value: value } };
      return Promise.resolve({ output: { ...output, $metadata: {} } as never, response: {} });
    },
    { step: 'initialize', name: 'ssm-answer', priority: 'high' },
  );
  return { client, names };
}

describe('api handler', () => {
  it('GET /api/v1/health through an API Gateway v2 event answers 200', async () => {
    const handler = createApiHandler({ container: () => memoryContainer() });

    const result = await handler(HEALTH, CONTEXT);

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body ?? '')).toEqual({ status: 'ok' });
    expect(result.headers).toMatchObject({ 'cache-control': 'no-store' });
  });

  it('reuses the app across invocations', async () => {
    let boots = 0;
    const handler = createApiHandler({
      container: () => {
        boots += 1;
        return memoryContainer();
      },
    });

    const [first, second] = await Promise.all([handler(HEALTH, CONTEXT), handler(HEALTH, CONTEXT)]);
    const third = await handler(HEALTH, CONTEXT);

    expect([first.statusCode, second.statusCode, third.statusCode]).toEqual([200, 200, 200]);
    expect(boots).toBe(1);
  });

  it('boots again on the next invocation when booting failed', async () => {
    let boots = 0;
    const handler = createApiHandler({
      container: () => {
        boots += 1;
        return boots === 1 ? Promise.reject(new Error('DynamoDB is unavailable')) : memoryContainer();
      },
    });

    await expect(handler(HEALTH, CONTEXT)).rejects.toThrow('DynamoDB is unavailable');
    expect((await handler(HEALTH, CONTEXT)).statusCode).toBe(200);
    expect(boots).toBe(2);
  });

  it('reads the origin secret from SSM once and asks every request for it', async () => {
    const ssm = ssmAnswering('origin-secret-for-tests');
    const handler = createApiHandler({
      container: () => memoryContainer({ ORIGIN_VERIFY_SECRET_PARAM: '/ladera/test/origin-verify' }),
      ssm: () => ssm.client,
    });

    const refused = await handler(HEALTH, CONTEXT);
    const allowed = await handler(
      { ...HEALTH, headers: { ...HEALTH.headers, 'x-origin-verify': 'origin-secret-for-tests' } },
      CONTEXT,
    );

    expect(refused.statusCode).toBe(403);
    expect(allowed.statusCode).toBe(200);
    expect(ssm.names).toEqual(['/ladera/test/origin-verify:true']);
  });

  it('fails to boot when the origin secret parameter is missing', async () => {
    const handler = createApiHandler({
      container: () => memoryContainer({ ORIGIN_VERIFY_SECRET_PARAM: '/ladera/test/origin-verify' }),
      ssm: () => ssmAnswering(undefined).client,
    });

    await expect(handler(HEALTH, CONTEXT)).rejects.toThrow(
      'Missing SSM parameter: /ladera/test/origin-verify',
    );
  });

  it('refuses to boot outside local without an origin secret', async () => {
    const handler = createApiHandler({ container: () => memoryContainer({ STAGE: 'dev' }) });

    await expect(handler(HEALTH, CONTEXT)).rejects.toThrow('origin-verify secret');
  });

  it('boots outside local when the origin secret is configured', async () => {
    const handler = createApiHandler({
      container: () => memoryContainer({ STAGE: 'dev', ORIGIN_VERIFY_SECRET: 'origin-secret-for-tests' }),
    });

    const result = await handler(
      { ...HEALTH, headers: { ...HEALTH.headers, 'x-origin-verify': 'origin-secret-for-tests' } },
      CONTEXT,
    );

    expect(result.statusCode).toBe(200);
  });
});

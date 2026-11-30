import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDocumentClient } from '../../../../src/shared/infrastructure/dynamodb/dynamo.client.js';

interface ReceivedRequest {
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

describe('createDocumentClient', () => {
  // Responde `{}` a cualquier petición y guarda lo que recibe.
  let server: Server;
  let endpoint: string;
  let received: ReceivedRequest[];

  beforeEach(async () => {
    received = [];
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        received.push({ headers: request.headers, body: Buffer.concat(chunks).toString('utf8') });
        response.writeHead(200, { 'content-type': 'application/x-amz-json-1.0' });
        response.end('{}');
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    endpoint = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterEach(async () => {
    server.close();
    await once(server, 'close');
  });

  it('talks to the given endpoint with local credentials, in the given region, with short timeouts', async () => {
    const client = createDocumentClient({ region: 'us-east-2', endpoint });

    await client.send(new ListTablesCommand({}));

    expect(received).toHaveLength(1);
    expect(received[0]?.headers.authorization).toMatch(/Credential=local\/\d{8}\/us-east-2\/dynamodb\//);
    // La configuración del manejador HTTP solo se resuelve con la primera petición.
    const handler = client.config.requestHandler as unknown as { httpHandlerConfigs(): object };
    expect(handler.httpHandlerConfigs()).toMatchObject({
      connectionTimeout: 1_000,
      requestTimeout: 3_000,
      throwOnRequestTimeout: true,
    });
    client.destroy();
  });

  it('drops undefined attributes instead of failing', async () => {
    const client = createDocumentClient({ region: 'us-east-1', endpoint });

    await client.send(new PutCommand({ TableName: 't', Item: { PK: 'A', SK: 'B', note: undefined } }));

    expect(received[0]?.body).not.toContain('note');
    client.destroy();
  });

  it('resolves the AWS endpoint and credentials by itself when no endpoint is given', async () => {
    const client = createDocumentClient({ region: 'us-east-1' });

    expect(await client.config.region()).toBe('us-east-1');
    expect(client.config.isCustomEndpoint).toBe(false);
    client.destroy();
  });
});

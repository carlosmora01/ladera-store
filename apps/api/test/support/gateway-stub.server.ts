import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Una respuesta guionada: estado y cuerpo JSON (o texto tal cual), con una demora opcional. */
export interface StubReply {
  readonly status: number;
  readonly body?: unknown;
  readonly raw?: string;
  readonly delayMs?: number;
}

export interface StubRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: unknown;
}

export interface GatewayStub {
  /** Termina en `/v1`, como la URL base de la pasarela. */
  readonly baseUrl: string;
  readonly requests: readonly StubRequest[];
  /** Encola respuestas, una por petición; sin respuestas en cola responde 500. */
  reply(...replies: StubReply[]): void;
  close(): Promise<void>;
}

/** Un servidor HTTP local que hace de pasarela: guarda cada petición y responde lo guionado. */
export async function startGatewayStub(): Promise<GatewayStub> {
  const requests: StubRequest[] = [];
  const queue: StubReply[] = [];

  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      requests.push({
        method: request.method ?? '',
        url: request.url ?? '',
        headers: request.headers,
        body: text === '' ? undefined : (JSON.parse(text) as unknown),
      });
      const reply = queue.shift() ?? { status: 500, body: { error: { type: 'STUB_HAS_NO_REPLY' } } };
      const send = (): void => {
        response.writeHead(reply.status, { 'content-type': 'application/json' });
        response.end(reply.raw ?? (reply.body === undefined ? '' : JSON.stringify(reply.body)));
      };
      if (reply.delayMs === undefined) send();
      else setTimeout(send, reply.delayMs).unref();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${String(port)}/v1`,
    requests,
    reply: (...replies) => {
      queue.push(...replies);
    },
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

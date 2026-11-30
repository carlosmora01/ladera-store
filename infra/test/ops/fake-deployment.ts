import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { TEST_GATEWAY_ORIGIN } from '../support/test-app.js';

// Servidores locales «sitio» y «API» que imitan un despliegue sano.
export interface Reply {
  readonly status: number;
  readonly type?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** No responde nunca: sirve para probar el tiempo límite. */
  readonly hang?: boolean;
}
export type Routes = Readonly<Record<string, Reply>>;

export const BODY_MARKER = 'BODY-MARKER-4f3a';
export const HEADER_MARKER = 'HEADER-MARKER-9c1e';

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=63072000',
  'x-content-type-options': 'nosniff',
  'content-security-policy': `default-src 'self'; connect-src 'self' ${TEST_GATEWAY_ORIGIN}; frame-ancestors 'none'`,
  'x-marker': HEADER_MARKER,
};

export const HEALTHY_SITE: Routes = {
  '/api/v1/health': {
    status: 200,
    type: 'application/json',
    headers: { 'cache-control': 'no-store' },
    body: `{"status":"ok","marker":"${BODY_MARKER}"}`,
  },
  '/api/v1/smoke-unknown-route': {
    status: 404,
    type: 'application/json',
    body: `{"statusCode":404,"marker":"${BODY_MARKER}"}`,
  },
  '/cafes/smoke-deep-link': {
    status: 200,
    type: 'text/html; charset=utf-8',
    body: `<html>${BODY_MARKER}</html>`,
  },
  '/': {
    status: 200,
    type: 'text/html; charset=utf-8',
    headers: SECURITY_HEADERS,
    body: `<html>${BODY_MARKER}</html>`,
  },
  '/assets/smoke-missing.js': { status: 403, type: 'application/xml', body: `<Error>${BODY_MARKER}</Error>` },
  '/openapi.json': {
    status: 200,
    type: 'application/json',
    body: `{"openapi":"3.1.0","marker":"${BODY_MARKER}"}`,
  },
};

export const HEALTHY_API: Routes = {
  '/api/v1/health': {
    status: 403,
    type: 'application/json',
    body: `{"message":"Forbidden","marker":"${BODY_MARKER}"}`,
  },
};

function listen(routes: Routes, open: Server[]): Promise<Server> {
  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    const reply = routes[path];
    if (reply === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('no route');
      return;
    }
    if (reply.hang === true) return;
    const headers: Record<string, string> = { ...reply.headers };
    if (reply.type !== undefined) headers['content-type'] = reply.type;
    response.writeHead(reply.status, headers).end(reply.body ?? '');
  });
  open.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve(server);
    });
  });
}

export interface FakeDeployment {
  readonly siteUrl: string;
  readonly apiEndpoint: string;
  /** Cierra los servidores y las conexiones colgadas. */
  close: () => Promise<void>;
}

/** Despliegue sano; `site` y `api` reemplazan rutas sueltas. */
export async function startFakeDeployment(
  overrides: { site?: Routes; api?: Routes } = {},
): Promise<FakeDeployment> {
  const open: Server[] = [];
  const site = await listen({ ...HEALTHY_SITE, ...overrides.site }, open);
  const api = await listen({ ...HEALTHY_API, ...overrides.api }, open);
  const urlOf = (server: Server) => `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

  return {
    siteUrl: urlOf(site),
    apiEndpoint: urlOf(api),
    close: async () => {
      await Promise.all(
        open.map(
          (server) =>
            new Promise<void>((resolve) => {
              server.closeAllConnections();
              server.close(() => {
                resolve();
              });
            }),
        ),
      );
    },
  };
}

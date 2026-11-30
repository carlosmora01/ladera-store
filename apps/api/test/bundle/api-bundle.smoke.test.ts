import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from '@jest/globals';

const bundle = (name: string): string =>
  fileURLToPath(new URL(`../../dist/${name}/index.mjs`, import.meta.url));
const HEALTH_EVENT = fileURLToPath(new URL('../support/events/api-gateway-v2.health.json', import.meta.url));

// La salida también trae los registros JSON del API; el resultado va en su propia línea, con esta marca.
const MARKER = 'HANDLER RESULT ';

/** Lo que hace Lambda: importa el paquete en un proceso de Node aparte y corre `body` con su `handler`. */
function runBundle(name: string, body: string, ...args: string[]): unknown {
  const file = bundle(name);
  expect(existsSync(file)).toBe(true);
  const script = [
    "import { readFileSync } from 'node:fs';",
    "import { pathToFileURL } from 'node:url';",
    'const { handler } = await import(pathToFileURL(process.argv[1]).href);',
    body,
    `console.log(${JSON.stringify(MARKER)} + JSON.stringify(result));`,
  ].join('\n');
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script, file, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT },
    timeout: 60_000,
  });
  expect(run.stderr).toBe('');
  expect(run.status).toBe(0);
  const line = run.stdout.split(/\r?\n/).find((candidate) => candidate.startsWith(MARKER)) ?? '';
  return JSON.parse(line.slice(MARKER.length));
}

describe('Lambda bundles', () => {
  it('answers GET /api/v1/health from dist/api/index.mjs with a real API Gateway v2 event', () => {
    const result = runBundle(
      'api',
      [
        "const event = JSON.parse(readFileSync(process.argv[2], 'utf8'));",
        "const result = await handler(event, { awsRequestId: 'smoke-test' });",
      ].join('\n'),
      HEALTH_EVENT,
    ) as { statusCode: number; body: string };

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ status: 'ok' });
  });

  it('answers a Delete from dist/seed/index.mjs with the stack id, without touching AWS', () => {
    const body =
      "const result = await handler({ RequestType: 'Delete', PhysicalResourceId: 'stack-resource-id' });";

    expect(runBundle('seed', body)).toEqual({
      PhysicalResourceId: 'stack-resource-id',
      Data: { created: 0 },
    });
  });

  it('loads dist/reconcile/index.mjs and exports its handler', () => {
    expect(runBundle('reconcile', 'const result = typeof handler;')).toBe('function');
  });
});

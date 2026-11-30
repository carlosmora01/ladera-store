import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from '@jest/globals';

const BUNDLE = fileURLToPath(new URL('../../dist/api/index.mjs', import.meta.url));
const EVENT = fileURLToPath(new URL('../support/events/api-gateway-v2.health.json', import.meta.url));

// La salida también trae los registros JSON del API; el resultado va en su propia línea, con esta marca.
const MARKER = 'HANDLER RESULT ';

// Lo que hace Lambda: importa el paquete en un proceso de Node aparte e invoca `handler` con un evento real.
const INVOKE = [
  "import { readFileSync } from 'node:fs';",
  "import { pathToFileURL } from 'node:url';",
  'const { handler } = await import(pathToFileURL(process.argv[1]).href);',
  "const event = JSON.parse(readFileSync(process.argv[2], 'utf8'));",
  "const result = await handler(event, { awsRequestId: 'smoke-test' });",
  `console.log(${JSON.stringify(MARKER)} + JSON.stringify(result));`,
].join('\n');

describe('api bundle', () => {
  it('answers GET /api/v1/health from dist/api/index.mjs with a real API Gateway v2 event', () => {
    expect(existsSync(BUNDLE)).toBe(true);

    const run = spawnSync(process.execPath, ['--input-type=module', '-e', INVOKE, BUNDLE, EVENT], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT },
      timeout: 60_000,
    });

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    const line = run.stdout.split(/\r?\n/).find((candidate) => candidate.startsWith(MARKER)) ?? '';
    const result = JSON.parse(line.slice(MARKER.length)) as { statusCode: number; body: string };
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ status: 'ok' });
  });
});

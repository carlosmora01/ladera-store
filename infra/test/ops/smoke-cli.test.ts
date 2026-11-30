import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { startFakeDeployment } from './fake-deployment.js';
import type { FakeDeployment, Routes } from './fake-deployment.js';

const INFRA_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TSX_CLI = createRequire(import.meta.url).resolve('tsx/cli');
const BIN = fileURLToPath(new URL('../../bin/smoke.ts', import.meta.url));

interface CliRun {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

// Asíncrono: los servidores de prueba viven en este proceso y deben seguir atendiendo.
function runCli(args: readonly string[]): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX_CLI, BIN, ...args], { cwd: INFRA_ROOT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

const started: FakeDeployment[] = [];

async function deployment(site: Routes = {}): Promise<FakeDeployment> {
  const fake = await startFakeDeployment({ site });
  started.push(fake);
  return fake;
}

afterEach(async () => {
  await Promise.all(started.splice(0).map((fake) => fake.close()));
});

// Cada caso arranca varios procesos con tsx.
jest.setTimeout(120_000);

describe('npm run smoke', () => {
  it('exits 1 with the usage when arguments are missing', async () => {
    for (const args of [
      [],
      ['--site', 'https://tienda.example'],
      ['--api', 'https://api.example'],
      ['--oops'],
    ]) {
      const run = await runCli(args);

      expect(run.code).toBe(1);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('Usage: npm run smoke -w infra -- --site <SiteUrl> --api <ApiEndpoint>');
    }
  });

  it('prints ok lines and exits 0 against a healthy deployment', async () => {
    const fake = await deployment();

    const run = await runCli(['--site', fake.siteUrl, '--api', fake.apiEndpoint]);

    expect(run.code).toBe(0);
    const lines = run.stdout.trim().split('\n');
    expect(lines).toHaveLength(7);
    expect(lines.every((line) => line.startsWith('ok   '))).toBe(true);
  });

  it('adds the public API check when --public-api is given', async () => {
    const fake = await deployment();

    const run = await runCli([
      '--site',
      fake.siteUrl,
      '--api',
      fake.apiEndpoint,
      '--public-api',
      fake.siteUrl,
    ]);

    expect(run.code).toBe(0);
    expect(run.stdout.trim().split('\n')).toHaveLength(8);
    expect(run.stdout).toContain('ok   public API answers on its own domain');
  });

  it('adds the www redirect check when --domain is given', async () => {
    const fake = await deployment();

    const run = await runCli([
      '--site',
      fake.siteUrl,
      '--api',
      fake.apiEndpoint,
      '--domain',
      'unreachable.invalid',
    ]);

    expect(run.code).toBe(1);
    expect(run.stdout).toContain('FAIL www redirects to the apex: ');
    expect(run.stdout).not.toContain('unreachable.invalid');
  });

  it('prints FAIL lines and exits 1 when a check fails', async () => {
    const fake = await deployment({
      '/cafes/smoke-deep-link': { status: 403, type: 'application/xml', body: '' },
    });

    const run = await runCli(['--site', fake.siteUrl, '--api', fake.apiEndpoint]);

    expect(run.code).toBe(1);
    expect(run.stdout).toContain(
      'FAIL deep link serves the SPA: HTTP 403 application/xml; missing: status 200, HTML content type',
    );
  });
});

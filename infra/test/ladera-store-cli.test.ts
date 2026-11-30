import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { STACK_PARTS, stackName } from '../src/config/names.js';
import {
  STUB_ASSETS_DIR,
  TEST_ACCOUNT,
  TEST_ALERT_EMAIL,
  TEST_GATEWAY_BASE_URL,
} from './support/test-app.js';

const INFRA_ROOT = fileURLToPath(new URL('..', import.meta.url));
const TSX_CLI = createRequire(import.meta.url).resolve('tsx/cli');
const BIN = fileURLToPath(new URL('../bin/ladera-store.ts', import.meta.url));
const DEPLOY_VARIABLES = [
  'DEPLOY_TARGET',
  'AWS_ACCOUNT_ID',
  'ALERT_EMAIL',
  'GITHUB_REPOSITORY',
  'DEPLOY_ENVIRONMENTS',
  'MONTHLY_BUDGET_USD',
  'PAYMENT_GATEWAY_BASE_URL',
  'LAMBDA_ASSETS_DIR',
  'CDK_OUTDIR',
];

interface CliRun {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const temporaryDirs: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function outputDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ladera-cdk-out-'));
  temporaryDirs.push(dir);
  return dir;
}

// Entorno limpio: solo las variables que cada caso fija.
function runCli(variables: Record<string, string>): Promise<CliRun> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !DEPLOY_VARIABLES.includes(name)),
  );
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX_CLI, BIN], { cwd: INFRA_ROOT, env: { ...env, ...variables } });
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

const STAGE_ENV = {
  DEPLOY_TARGET: 'dev',
  AWS_ACCOUNT_ID: TEST_ACCOUNT,
  ALERT_EMAIL: TEST_ALERT_EMAIL,
  PAYMENT_GATEWAY_BASE_URL: TEST_GATEWAY_BASE_URL,
  LAMBDA_ASSETS_DIR: STUB_ASSETS_DIR,
};

// Cada caso arranca un proceso con tsx; el último sintetiza tres pilas.
jest.setTimeout(120_000);

describe('cdk app entry', () => {
  it('prints the configuration problems without a stack trace and exits 1', async () => {
    const run = await runCli({});

    expect(run.code).toBe(1);
    expect(run.stderr).toContain('Invalid deploy configuration');
    expect(run.stderr).toContain('DEPLOY_TARGET');
    expect(run.stderr).not.toMatch(/^\s+at /m);
  });

  it('prints the bundle hint when a Lambda bundle is missing and exits 1', async () => {
    const out = await outputDir();

    const run = await runCli({ ...STAGE_ENV, LAMBDA_ASSETS_DIR: join(out, 'missing'), CDK_OUTDIR: out });

    expect(run.code).toBe(1);
    expect(run.stderr).toContain('npm run bundle -w apps/api');
    expect(run.stderr).not.toMatch(/^\s+at /m);
    expect(existsSync(join(out, 'manifest.json'))).toBe(false);
  });

  it('synthesizes the three dev stacks with the stub bundles', async () => {
    const out = await outputDir();

    const run = await runCli({ ...STAGE_ENV, CDK_OUTDIR: out });

    expect(run.code).toBe(0);
    for (const part of STACK_PARTS) {
      expect(existsSync(join(out, `${stackName('dev', part)}.template.json`))).toBe(true);
    }
  });
});

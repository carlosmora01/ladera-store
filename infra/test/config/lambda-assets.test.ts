import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from '@jest/globals';

import { DeployConfigError } from '../../src/config/deploy-config.js';
import { resolveLambdaAssets } from '../../src/config/lambda-assets.js';
import { STUB_ASSETS_DIR } from '../support/test-app.js';

const temporaryDirs: string[] = [];

// Captura el error para poder revisar su tipo y sus variables.
function failureOf(dir: string): DeployConfigError {
  try {
    resolveLambdaAssets(dir);
  } catch (error) {
    if (error instanceof DeployConfigError) return error;
    throw error;
  }
  throw new Error('resolveLambdaAssets did not fail');
}

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('resolveLambdaAssets', () => {
  it('resolves the three bundle folders of the stub directory', () => {
    expect(resolveLambdaAssets(STUB_ASSETS_DIR)).toEqual({
      api: join(STUB_ASSETS_DIR, 'api'),
      reconcile: join(STUB_ASSETS_DIR, 'reconcile'),
      seed: join(STUB_ASSETS_DIR, 'seed'),
    });
  });

  it('fails with the bundle hint when one index.mjs is missing', async () => {
    const copy = await mkdtemp(join(tmpdir(), 'ladera-assets-'));
    temporaryDirs.push(copy);
    await cp(STUB_ASSETS_DIR, copy, { recursive: true });
    await rm(join(copy, 'seed', 'index.mjs'));

    expect(() => resolveLambdaAssets(copy)).toThrow(
      /^Missing Lambda bundle .*seed\/index\.mjs: run "npm run bundle -w apps\/api" or set LAMBDA_ASSETS_DIR$/,
    );
  });

  it('fails with a DeployConfigError that names LAMBDA_ASSETS_DIR', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'ladera-assets-'));
    temporaryDirs.push(empty);

    for (const dir of [empty, join(empty, 'does-not-exist')]) {
      const error = failureOf(dir);

      expect(error).toBeInstanceOf(DeployConfigError);
      expect(error.variables).toEqual(['LAMBDA_ASSETS_DIR']);
      expect(error.message).toMatch(/^Missing Lambda bundle .*api\/index\.mjs: /);
    }
  });
});

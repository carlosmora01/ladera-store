import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { runInWorkspaces } from './run-in-workspaces.mjs';

describe('runInWorkspaces', () => {
  let root;

  const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value));
  const addWorkspace = (name, scripts) => {
    mkdirSync(join(root, 'apps', name), { recursive: true });
    writeJson(join(root, 'apps', name, 'package.json'), { name, version: '0.0.0', scripts });
  };
  const run = (script) => runInWorkspaces(script, root, { stdio: 'pipe' });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'workspaces-'));
    writeJson(join(root, 'package.json'), { name: 'sandbox', private: true, workspaces: ['apps/*'] });
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test('succeeds when there are no workspaces yet', () => {
    assert.equal(run('typecheck'), 0);
  });

  test('succeeds when no workspace defines the script', () => {
    addWorkspace('demo', { build: 'node -e "0"' });

    assert.equal(run('typecheck'), 0);
  });

  test('runs the script in the workspace and passes when it passes', () => {
    addWorkspace('demo', { verify: `node -e "require('node:fs').writeFileSync('ran.txt', '')"` });

    assert.equal(run('verify'), 0);
    assert.ok(existsSync(join(root, 'apps', 'demo', 'ran.txt')));
  });

  test('fails when the workspace script fails', () => {
    addWorkspace('demo', { verify: 'node -e "process.exit(3)"' });

    assert.notEqual(run('verify'), 0);
  });

  test('rejects script names that are not plain npm script names', () => {
    assert.throws(() => run('verify; echo hi'), /Invalid script name/);
  });
});

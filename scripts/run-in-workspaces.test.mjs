import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { makeTempDir } from './git-test-helpers.mjs';
import { runInWorkspaces } from './run-in-workspaces.mjs';

const SCRIPT = fileURLToPath(new URL('./run-in-workspaces.mjs', import.meta.url));

describe('runInWorkspaces', () => {
  let root;

  const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value));
  const setWorkspaces = (workspaces) =>
    writeJson(join(root, 'package.json'), { name: 'sandbox', workspaces });
  const addWorkspace = (name, scripts, base = 'apps') => {
    mkdirSync(join(root, base, name), { recursive: true });
    writeJson(join(root, base, name, 'package.json'), { name, version: '0.0.0', scripts });
  };
  const run = (script) => runInWorkspaces(script, root, { stdio: 'pipe' });

  beforeEach(() => {
    root = makeTempDir('workspaces');
    setWorkspaces(['apps/*']);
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

  test('understands an exact folder as a workspace', () => {
    setWorkspaces(['infra']);
    mkdirSync(join(root, 'infra'));
    writeJson(join(root, 'infra', 'package.json'), {
      name: 'infra',
      scripts: { verify: 'node -e "process.exit(4)"' },
    });

    assert.notEqual(run('verify'), 0);
  });

  test('rejects script names that are not plain npm script names', () => {
    assert.throws(() => run('verify; echo hi'), /Invalid script name/);
  });

  test('fails closed on a workspaces pattern it does not understand', () => {
    addWorkspace('demo', { verify: 'node -e "process.exit(3)"' });

    for (const pattern of ['apps/**', 'apps/{demo,web}', 'apps/d*mo', '!apps/demo', 'apps/de[m]o']) {
      setWorkspaces([pattern]);
      assert.throws(() => run('verify'), /Unsupported workspaces pattern/, pattern);
    }
  });

  test('fails closed when the workspaces setting is missing or not a list of patterns', () => {
    for (const workspaces of [undefined, { packages: ['apps/*'] }, 'apps/*', [42]]) {
      setWorkspaces(workspaces);
      assert.throws(() => run('verify'), /Unsupported workspaces setting/);
    }
  });
});

describe('command line', () => {
  let dirs;
  const track = (dir) => {
    dirs.push(dir);
    return dir;
  };
  const newRoot = (workspaces, scripts) => {
    const root = track(makeTempDir('cli'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'sandbox', workspaces }));
    if (scripts) {
      mkdirSync(join(root, 'apps', 'demo'), { recursive: true });
      writeFileSync(join(root, 'apps', 'demo', 'package.json'), JSON.stringify({ name: 'demo', scripts }));
    }
    return root;
  };
  const runCli = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

  beforeEach(() => {
    dirs = [];
  });
  afterEach(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  test('exits 0 and skips when there are no workspaces', () => {
    const result = runCli(SCRIPT, 'verify', newRoot(['apps/*']));

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /No workspaces yet/);
  });

  test('exits non-zero when a workspace script fails', () => {
    const root = newRoot(['apps/*'], { verify: 'node -e "process.exit(3)"' });

    assert.notEqual(runCli(SCRIPT, 'verify', root).status, 0);
  });

  test('exits non-zero with a clear message on an unsupported pattern', () => {
    const result = runCli(SCRIPT, 'verify', newRoot(['apps/**']));

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unsupported workspaces pattern: apps\/\*\*/);
  });

  test('still runs the workspaces when reached through a symlinked directory', () => {
    const root = newRoot(['apps/*'], { verify: 'node -e "process.exit(3)"' });
    // Copia del script en una carpeta real, con un enlace (junction en Windows) apuntando a ella.
    const sandbox = track(makeTempDir('linked'));
    mkdirSync(join(sandbox, 'real'));
    copyFileSync(SCRIPT, join(sandbox, 'real', 'run-in-workspaces.mjs'));
    symlinkSync(join(sandbox, 'real'), join(sandbox, 'link'), 'junction');

    const result = runCli(join(sandbox, 'link', 'run-in-workspaces.mjs'), 'verify', root);

    assert.notEqual(result.status, 0, `the workspaces were skipped: ${result.stdout}`);
  });
});

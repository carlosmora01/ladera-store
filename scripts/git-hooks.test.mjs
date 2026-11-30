import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { commitAll, git, initRepo, makeTempDir, writeFiles } from './git-test-helpers.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SETUP_SCRIPT = join(REPO_ROOT, 'scripts', 'setup-git-hooks.mjs');
const HOOK = join(REPO_ROOT, '.githooks', 'pre-push');

const tempDirs = [];
const track = (dir) => {
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const hooksPathOf = (repo) =>
  spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: repo, encoding: 'utf8' });
const runSetup = (cwd) => spawnSync(process.execPath, [SETUP_SCRIPT], { cwd, encoding: 'utf8' });

describe('setup-git-hooks (the prepare script)', () => {
  test('points core.hooksPath at .githooks in the root of a git work tree', () => {
    const repo = track(initRepo());

    const result = runSetup(repo);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(hooksPathOf(repo).stdout.trim(), '.githooks');
  });

  test('does nothing and does not fail outside git', () => {
    const dir = track(makeTempDir('no-git'));

    const result = runSetup(dir);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout + result.stderr, '');
  });

  test('does not touch a parent repository when run from one of its subfolders', () => {
    const repo = track(initRepo());
    writeFiles(repo, { 'pkg/readme.txt': 'x\n' });

    const result = runSetup(join(repo, 'pkg'));

    assert.equal(result.status, 0, result.stderr);
    assert.notEqual(hooksPathOf(repo).status, 0, 'core.hooksPath must stay unset');
  });
});

describe('pre-push hook', () => {
  test('is versioned with the executable bit', () => {
    assert.match(git(REPO_ROOT, 'ls-files', '-s', '.githooks/pre-push'), /^100755 /);
  });

  test('blocks the push when check:names fails and lets it through when it passes', () => {
    const remote = track(makeTempDir('remote'));
    git(remote, 'init', '-q', '--bare', '-b', 'main');
    const repo = track(initRepo());
    const setCheck = (exitCode) =>
      writeFiles(repo, {
        'package.json': JSON.stringify({ scripts: { 'check:names': `node -e "process.exit(${exitCode})"` } }),
      });

    mkdirSync(join(repo, '.githooks'));
    copyFileSync(HOOK, join(repo, '.githooks', 'pre-push'));
    chmodSync(join(repo, '.githooks', 'pre-push'), 0o755);
    git(repo, 'config', 'core.hooksPath', '.githooks');
    git(repo, 'remote', 'add', 'origin', remote);

    setCheck(1);
    commitAll(repo, 'chore: failing check');
    assert.throws(
      () => git(repo, 'push', 'origin', 'main'),
      (error) => /push aborted/.test(error.stderr),
    );

    setCheck(0);
    commitAll(repo, 'chore: passing check');
    git(repo, 'push', 'origin', 'main');
    assert.match(git(remote, 'log', '--format=%s', 'main'), /passing check/);
  });
});

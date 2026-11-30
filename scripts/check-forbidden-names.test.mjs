import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { collectEntries, findForbidden, formatFinding, maskMatch } from './check-forbidden-names.mjs';
import { commitAll, git, initRepo, makeTempDir, writeFiles } from './git-test-helpers.mjs';

// Palabra de prueba: el módulo solo conoce hashes, así que la prueba calcula el suyo.
const WORD = 'cafetal';
const config = {
  hashes: [createHash('sha256').update(WORD).digest('hex')],
  lengths: [WORD.length],
};

describe('findForbidden', () => {
  test('detects the word inside file contents', () => {
    const entries = [{ source: 'src/store.ts', text: `const brand = '${WORD}';\n` }];

    assert.deepEqual(findForbidden(entries, config), [{ source: 'src/store.ts', match: WORD }]);
  });

  test('detects it case-insensitively and inside identifiers', () => {
    const entries = [
      { source: 'a.env', text: 'CAFETAL_KEY=1' },
      { source: 'b.ts', text: 'const myCafetalClient = null;' },
      { source: 'c.md', text: 'see https://api.cafetal.dev/v1' },
    ];

    const sources = findForbidden(entries, config).map((finding) => finding.source);

    assert.deepEqual(sources, ['a.env', 'b.ts', 'c.md']);
  });

  test('returns nothing when the word is absent', () => {
    const entries = [
      { source: 'src/store.ts', text: 'const brand = "ladera"; // cafe de la ladera' },
      { source: 'short.txt', text: 'cafe tal' },
    ];

    assert.deepEqual(findForbidden(entries, config), []);
  });

  test('checks paths and commit messages as entries too', () => {
    const entries = [
      { source: 'path:src/cafetal-client.ts', text: 'src/cafetal-client.ts' },
      { source: 'commit:1a2b3c', text: 'feat: add Cafetal client' },
      { source: 'branch', text: 'feat/clean-branch' },
    ];

    assert.deepEqual(findForbidden(entries, config), [
      { source: 'path:src/cafetal-client.ts', match: WORD },
      { source: 'commit:1a2b3c', match: WORD },
    ]);
  });

  test('reports a word once per entry even if it repeats', () => {
    const entries = [{ source: 'a.txt', text: 'cafetal cafetal CAFETAL' }];

    assert.equal(findForbidden(entries, config).length, 1);
  });

  test('refuses an empty configuration instead of silently passing', () => {
    assert.throws(() => findForbidden([], { hashes: [], lengths: [5] }), /at least one hash/);
    assert.throws(() => findForbidden([], { hashes: config.hashes, lengths: [] }), /at least one hash/);
  });
});

describe('maskMatch and formatFinding', () => {
  test('keep only the first and the last letter', () => {
    assert.equal(maskMatch(WORD), 'c*****l');
    assert.equal(formatFinding({ source: 'path:a.txt', match: WORD }), 'path:a.txt: c*****l');
  });
});

// Directorios temporales creados por las pruebas; se borran al terminar cada una.
const tempDirs = [];
const track = (dir) => {
  tempDirs.push(dir);
  return dir;
};
const newRepo = (branch) => track(initRepo(branch));
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const normalize = (source) =>
  source
    .replace(/commit:[0-9a-f]{40}/, 'commit:<sha>')
    .replace(/history:[0-9a-f]{7}/, 'history:<blob>')
    .replace(/tag:[0-9a-f]{7}/, 'tag:<sha>');
const findingSources = (repo, env = {}) =>
  findForbidden(collectEntries(repo, env), config)
    .map((finding) => normalize(finding.source))
    .sort();

describe('collectEntries', () => {
  test('scans the working tree, paths, commit messages and ref names', () => {
    const repo = newRepo(`feat/${WORD}-branch`);
    writeFiles(repo, {
      'src/notes.txt': `the ${WORD} brand\n`,
      [`${WORD}.md`]: 'clean content\n',
      'logo.png': WORD, // binario por extensión: no se lee el contenido
    });
    commitAll(repo, `feat: add ${WORD} notes`);
    commitAll(repo, `fix: rename ${WORD}`);
    writeFiles(repo, { 'untracked.txt': `${WORD} again\n` });

    const sources = findingSources(repo, { GITHUB_HEAD_REF: `fix/${WORD}-pr` });

    assert.deepEqual(sources, [
      `branch:fix/${WORD}-pr`,
      'commit:<sha>',
      'commit:<sha>',
      'history:<blob>:src/notes.txt',
      `path:${WORD}.md`,
      `ref:refs/heads/feat/${WORD}-branch`,
      'src/notes.txt',
      'untracked.txt',
    ]);
  });

  test('finds a word that was added in one commit and removed in a later one', () => {
    const repo = newRepo();
    writeFiles(repo, { 'notes.txt': `the ${WORD} brand\n`, [`old-${WORD}.txt`]: 'x\n' });
    commitAll(repo, 'chore: add notes');
    rmSync(join(repo, `old-${WORD}.txt`));
    writeFiles(repo, { 'notes.txt': 'clean now\n' });
    commitAll(repo, 'chore: clean notes');

    assert.deepEqual(findingSources(repo), ['history:<blob>:notes.txt', `path:old-${WORD}.txt`]);
  });

  test('scans every reachable ref: other branches, tags and annotated tag messages', () => {
    const repo = newRepo();
    writeFiles(repo, { 'readme.txt': 'clean\n' });
    commitAll(repo, 'chore: start');
    git(repo, 'switch', '-q', '-c', 'side');
    writeFiles(repo, { 'secret.txt': `${WORD}\n` });
    commitAll(repo, 'chore: side work');
    git(repo, 'switch', '-q', 'main');
    git(repo, 'tag', '-a', 'v1', '-m', `release ${WORD}`);
    git(repo, 'tag', `rc-${WORD}`);

    assert.deepEqual(findingSources(repo), [
      'history:<blob>:secret.txt',
      `ref:refs/tags/rc-${WORD}`,
      'tag:<sha>:v1',
    ]);
  });

  test('reads each blob once even when it appears in several files and commits', () => {
    const repo = newRepo();
    writeFiles(repo, { 'a.txt': `${WORD}\n`, 'b.txt': `${WORD}\n` });
    commitAll(repo, 'chore: add two copies');
    writeFiles(repo, { 'c.txt': `${WORD}\n` });
    commitAll(repo, 'chore: add a third copy');

    const history = collectEntries(repo, {}).filter((entry) => entry.source.startsWith('history:'));

    assert.deepEqual(
      history.map((entry) => normalize(entry.source)),
      ['history:<blob>:a.txt'],
    );
  });

  test('does not read the content of lockfiles but still checks their paths', () => {
    const repo = newRepo();
    writeFiles(repo, {
      'package-lock.json': `{ "integrity": "${WORD}" }\n`,
      [`${WORD}/package-lock.json`]: `{ "integrity": "${WORD}" }\n`,
    });
    commitAll(repo, 'chore: add lockfiles');

    assert.deepEqual(findingSources(repo), [`path:${WORD}`, `path:${WORD}/package-lock.json`]);
  });
});

describe('command line', () => {
  const SCRIPT = fileURLToPath(new URL('./check-forbidden-names.mjs', import.meta.url));

  const writeConfig = () => {
    const file = join(track(makeTempDir('config')), 'names.json');
    writeFileSync(file, JSON.stringify({ sha256: config.hashes, lengths: config.lengths }));
    return file;
  };
  const runCli = (script, repo, configFile) =>
    spawnSync(process.execPath, [script, '--root', repo, '--config', configFile], { encoding: 'utf8' });

  test('exits 0 and says so when the repository is clean', () => {
    const repo = newRepo();
    writeFiles(repo, { 'readme.txt': 'clean\n' });
    commitAll(repo, 'chore: start');

    const result = runCli(SCRIPT, repo, writeConfig());

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /check:names OK/);
  });

  test('exits 1 with a masked finding when the word is only in removed history', () => {
    const repo = newRepo();
    writeFiles(repo, { 'src/notes.txt': `the ${WORD} brand\n` });
    commitAll(repo, 'chore: add notes');
    writeFiles(repo, { 'src/notes.txt': 'clean now\n' });
    commitAll(repo, 'chore: clean notes');

    const result = runCli(SCRIPT, repo, writeConfig());

    assert.equal(result.status, 1);
    assert.match(result.stderr, /history:[0-9a-f]{7}:src\/notes\.txt: c\*{5}l/);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(WORD));
  });

  test('exits non-zero when the configuration cannot be read', () => {
    const repo = newRepo();
    writeFiles(repo, { 'readme.txt': 'clean\n' });
    commitAll(repo, 'chore: start');

    const result = runCli(SCRIPT, repo, join(repo, 'missing.json'));

    assert.notEqual(result.status, 0);
  });

  test('still runs when the script is reached through a symlinked directory', () => {
    const repo = newRepo();
    writeFiles(repo, { 'src/notes.txt': `the ${WORD} brand\n` });
    commitAll(repo, 'chore: add notes');
    // Copia del script en una carpeta real, con un enlace (junction en Windows) apuntando a ella.
    const sandbox = track(makeTempDir('linked'));
    const realDir = join(sandbox, 'real');
    writeFiles(sandbox, { 'real/.keep': '' });
    copyFileSync(SCRIPT, join(realDir, 'check-forbidden-names.mjs'));
    symlinkSync(realDir, join(sandbox, 'link'), 'junction');

    const result = runCli(join(sandbox, 'link', 'check-forbidden-names.mjs'), repo, writeConfig());

    assert.equal(result.status, 1, `main() did not run: ${result.stdout}${result.stderr}`);
  });
});

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { collectEntries, findForbidden, formatFinding, maskMatch } from './check-forbidden-names.mjs';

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

describe('collectEntries', () => {
  const gitOptions = [
    ...['-c', 'user.name=Test', '-c', 'user.email=test@example.com'],
    ...['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'],
  ];
  const git = (cwd, ...args) =>
    execFileSync('git', [...gitOptions, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });

  test('builds entries from files, paths, commit messages and branch names', () => {
    const repo = mkdtempSync(join(tmpdir(), 'guard-'));
    try {
      git(repo, 'init', '-q', '-b', `feat/${WORD}-branch`);
      mkdirSync(join(repo, 'src'));
      writeFileSync(join(repo, 'src', 'notes.txt'), `the ${WORD} brand\n`);
      writeFileSync(join(repo, `${WORD}.md`), 'clean content\n');
      writeFileSync(join(repo, 'logo.png'), WORD); // binario por extensión: no se lee el contenido
      git(repo, 'add', '.');
      git(repo, 'commit', '-q', '-m', `feat: add ${WORD} notes`);
      git(repo, 'commit', '-q', '--allow-empty', '-m', `fix: rename ${WORD}`);
      writeFileSync(join(repo, 'untracked.txt'), `${WORD} again\n`);

      const entries = collectEntries(repo, { GITHUB_HEAD_REF: `fix/${WORD}-pr` });
      const sources = findForbidden(entries, config)
        .map((finding) => finding.source.replace(/commit:[0-9a-f]{40}/, 'commit:<sha>'))
        .sort();

      assert.deepEqual(sources, [
        `branch:feat/${WORD}-branch`,
        `branch:fix/${WORD}-pr`,
        'commit:<sha>',
        'commit:<sha>',
        `path:${WORD}.md`,
        'src/notes.txt',
        'untracked.txt',
      ]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

// Utilidades de las pruebas: repos git temporales y comandos de git sin ruido ni configuración global.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const GIT_OPTIONS = [
  ...['-c', 'user.name=Test', '-c', 'user.email=test@example.com'],
  ...['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'],
];

export const makeTempDir = (prefix) => mkdtempSync(join(tmpdir(), `${prefix}-`));

export const git = (cwd, ...args) =>
  execFileSync('git', [...GIT_OPTIONS, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });

export function initRepo(branch = 'main') {
  const dir = makeTempDir('repo');
  git(dir, 'init', '-q', '-b', branch);
  return dir;
}

/** Escribe archivos `{ ruta: contenido }` creando las carpetas que falten. */
export function writeFiles(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

export function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--allow-empty', '-m', message);
}

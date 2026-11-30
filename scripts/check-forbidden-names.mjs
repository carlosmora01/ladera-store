// Guardia de nombres prohibidos. Solo conoce hashes SHA-256: la palabra nunca se escribe en el repo.
// Revisa contenido de archivos, rutas, mensajes de commit y nombre de rama.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Los binarios no se leen como texto; su ruta sí se revisa.
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.pdf',
  '.zip',
  '.gz',
  '.mp3',
  '.mp4',
  '.webm',
]);

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/**
 * @param {{ source: string; text: string }[]} entries
 * @param {{ hashes: string[]; lengths: number[] }} config
 * @returns {{ source: string; match: string }[]}
 */
export function findForbidden(entries, { hashes, lengths }) {
  if (hashes.length === 0 || lengths.length === 0) {
    throw new Error('Forbidden-name config needs at least one hash and one length');
  }
  const forbidden = new Set(hashes);
  const verdicts = new Map(); // las ventanas se repiten mucho: se hashea una sola vez cada una
  const isForbidden = (window) => {
    let verdict = verdicts.get(window);
    if (verdict === undefined) {
      verdict = forbidden.has(sha256(window));
      verdicts.set(window, verdict);
    }
    return verdict;
  };

  const findings = [];
  for (const { source, text } of entries) {
    const matches = new Set();
    for (const [sequence] of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
      for (const length of lengths) {
        for (let start = 0; start + length <= sequence.length; start += 1) {
          const window = sequence.slice(start, start + length);
          if (isForbidden(window)) matches.add(window);
        }
      }
    }
    for (const match of matches) findings.push({ source, match });
  }
  return findings;
}

/** Deja solo la primera y la última letra para no repetir la palabra en los logs. */
export function maskMatch(match) {
  return `${match.at(0)}${'*'.repeat(Math.max(match.length - 2, 0))}${match.at(-1)}`;
}

export const formatFinding = ({ source, match }) => `${source}: ${maskMatch(match)}`;

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

function readText(cwd, path) {
  try {
    return readFileSync(join(cwd, path), 'utf8');
  } catch (error) {
    // Un archivo borrado del disco pero aún en el índice no es un hallazgo.
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return null;
    throw error;
  }
}

/** Arma las entradas del repo: archivos (contenido y ruta), mensajes de commit y rama. */
export function collectEntries(cwd, env = process.env) {
  const entries = [];

  const paths = git(cwd, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter(Boolean);
  for (const path of new Set(paths)) {
    entries.push({ source: `path:${path}`, text: path });
    if (BINARY_EXTENSIONS.has(extname(path).toLowerCase())) continue;
    const text = readText(cwd, path);
    if (text !== null) entries.push({ source: path, text });
  }

  // Formato: "<sha>\0<mensaje>\0" por commit, con un salto de línea entre registros.
  const log = git(cwd, ['log', '--format=%H%x00%B%x00']).split('\0');
  for (let index = 0; index + 1 < log.length; index += 2) {
    entries.push({ source: `commit:${log[index].trim()}`, text: log[index + 1] });
  }

  // En un PR el checkout queda desacoplado: la rama real llega por GITHUB_HEAD_REF.
  const branches = [git(cwd, ['branch', '--show-current']).trim(), env.GITHUB_HEAD_REF ?? ''];
  for (const branch of new Set(branches.filter(Boolean))) {
    entries.push({ source: `branch:${branch}`, text: branch });
  }
  return entries;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const config = JSON.parse(readFileSync(join(root, 'scripts', 'forbidden-names.json'), 'utf8'));
  const entries = collectEntries(root);
  const findings = findForbidden(entries, { hashes: config.sha256, lengths: config.lengths });

  if (findings.length === 0) {
    console.log(`check:names OK (${entries.length} entries)`);
    return;
  }
  console.error('Forbidden name found in:');
  for (const finding of findings) console.error(`  ${formatFinding(finding)}`);
  process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

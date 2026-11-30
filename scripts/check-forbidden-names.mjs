// Guardia de nombres prohibidos. Solo conoce hashes SHA-256: la palabra nunca se escribe en el repo.
// Revisa el árbol de trabajo y TODO el historial: blobs de cualquier ref, rutas que alguna vez existieron,
// mensajes de commit, tags anotados y nombres de refs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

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
// El lockfile tampoco se lee: sus hashes de integridad pueden dar un falso positivo al azar.
const SKIPPED_FILES = new Set(['package-lock.json']);
const isContentSkipped = (path) =>
  BINARY_EXTENSIONS.has(extname(path).toLowerCase()) || SKIPPED_FILES.has(basename(path));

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

const MAX_BUFFER = 1024 * 1024 * 1024;
const git = (cwd, args, input) =>
  execFileSync('git', args, { cwd, input, encoding: 'utf8', maxBuffer: MAX_BUFFER });
const gitBuffer = (cwd, args, input) => execFileSync('git', args, { cwd, input, maxBuffer: MAX_BUFFER });

function readText(cwd, path) {
  try {
    return readFileSync(join(cwd, path), 'utf8');
  } catch (error) {
    // Un archivo borrado del disco pero aún en el índice no es un hallazgo.
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return null;
    throw error;
  }
}

/** Archivos del árbol de trabajo (rastreados y nuevos sin ignorar): ruta y contenido. */
function addWorkingTree(cwd, add) {
  const listing = git(cwd, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  for (const path of new Set(listing.split('\0').filter(Boolean))) {
    add(`path:${path}`, path);
    if (isContentSkipped(path)) continue;
    const text = readText(cwd, path);
    if (text !== null) add(path, text);
  }
}

// Registro de `git log --raw -z`: ":<modo> <modo nuevo> <id> <id nuevo> <estado>" y luego la ruta.
const RAW_RECORD = /^:\d{6} \d{6} [0-9a-f]+ ([0-9a-f]+) ([A-Z])\d*$/;

/**
 * Cada (objeto, ruta) que alguna vez estuvo en el árbol de un commit, directorios incluidos. `rev-list
 * --objects` imprime cada objeto una sola vez, con la primera ruta que ve: un renombre o un archivo
 * idéntico a otro quedarían con un solo nombre. Con `-m` también se ven los merges. Lo que se borra
 * ya apareció antes como alta o cambio, así que se omiten las bajas.
 */
function treeEntries(cwd) {
  const args = ['log', '--all', '--root', '-m', '--raw', '-t', '--no-renames', '--no-abbrev', '-z'];
  const tokens = git(cwd, [...args, '--no-show-signature', '--format=']).split('\0');
  const entries = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index].replace(/^\n+/, '');
    if (token === '') continue;
    const record = RAW_RECORD.exec(token);
    const path = tokens[index + 1];
    if (record === null || path === undefined)
      throw new Error(`Unexpected git log output: ${token.slice(0, 60)}`);
    index += 1;
    if (record[2] !== 'D') entries.push({ id: record[1], path });
  }
  return entries;
}

/** Objetos alcanzables desde cualquier ref: id del objeto -> todas las rutas con las que apareció. */
function reachableObjects(cwd) {
  const objects = new Map();
  const remember = (id, path) => {
    if (!objects.has(id)) objects.set(id, new Set());
    if (path !== undefined) objects.get(id).add(path);
  };
  for (const line of git(cwd, ['rev-list', '--objects', '--all']).split('\n')) {
    if (line === '') continue;
    const space = line.indexOf(' ');
    remember(space === -1 ? line : line.slice(0, space), space === -1 ? undefined : line.slice(space + 1));
  }
  for (const { id, path } of treeEntries(cwd)) remember(id, path);
  return objects;
}

/** Lee blobs y tags en un solo `git cat-file --batch`: "<id> <tipo> <tamaño>\n<contenido>\n". */
function readObjects(cwd, ids) {
  const output = gitBuffer(cwd, ['cat-file', '--batch'], `${ids.join('\n')}\n`);
  const objects = [];
  let offset = 0;
  while (offset < output.length) {
    const eol = output.indexOf(10, offset);
    const [id, type, size] = output.toString('utf8', offset, eol).split(' ');
    if (type === undefined || size === undefined) throw new Error(`Cannot read git object ${id}`);
    const start = eol + 1;
    const end = start + Number(size);
    objects.push({ id, type, text: output.toString('utf8', start, end) });
    offset = end + 1;
  }
  return objects;
}

/** Todo el historial: rutas, blobs (una vez por id), tags anotados, mensajes de commit y refs. */
function addHistory(cwd, add) {
  const reachable = reachableObjects(cwd);
  for (const paths of reachable.values()) {
    for (const path of paths) add(`path:${path}`, path);
  }

  // Se lee el contenido de un blob solo si alguna de sus rutas no está excluida (o si no tiene ruta).
  const pathsOf = (id) => [...reachable.get(id)].sort();
  const readable = (id) => {
    const paths = pathsOf(id);
    return paths.length === 0 || paths.some((path) => !isContentSkipped(path));
  };
  const ids = [...reachable.keys()];
  const types = git(cwd, ['cat-file', '--batch-check=%(objectname) %(objecttype)'], `${ids.join('\n')}\n`);
  const wanted = types
    .split('\n')
    .map((line) => line.split(' '))
    .filter(([id, type]) => type === 'tag' || (type === 'blob' && readable(id)))
    .map(([id]) => id);

  if (wanted.length > 0) {
    for (const { id, type, text } of readObjects(cwd, wanted)) {
      const path = pathsOf(id).find((candidate) => !isContentSkipped(candidate));
      const label = type === 'tag' ? `tag:${id.slice(0, 7)}` : `history:${id.slice(0, 7)}`;
      add(path === undefined ? label : `${label}:${path}`, text);
    }
  }

  // Formato: "<sha>\0<mensaje>\0" por commit, con un salto de línea entre registros.
  const log = git(cwd, ['log', '--all', '--format=%H%x00%B%x00']).split('\0');
  for (let index = 0; index + 1 < log.length; index += 2) {
    add(`commit:${log[index].trim()}`, log[index + 1]);
  }
  for (const ref of git(cwd, ['for-each-ref', '--format=%(refname)']).split('\n')) {
    if (ref !== '') add(`ref:${ref}`, ref);
  }
}

/** Arma las entradas a revisar: árbol de trabajo, historial completo y la rama del PR en CI. */
export function collectEntries(cwd, env = process.env) {
  const entries = [];
  const seen = new Set();
  const add = (source, text) => {
    if (seen.has(source)) return;
    seen.add(source);
    entries.push({ source, text });
  };

  addWorkingTree(cwd, add);
  addHistory(cwd, add);
  // En un PR el checkout queda desacoplado y la rama real solo llega por GITHUB_HEAD_REF.
  if (env.GITHUB_HEAD_REF) add(`branch:${env.GITHUB_HEAD_REF}`, env.GITHUB_HEAD_REF);
  return entries;
}

/** Uso: `node check-forbidden-names.mjs [--root <repo>] [--config <json>]`. Pone el código de salida. */
export function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: { root: { type: 'string' }, config: { type: 'string' } },
  });
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const root = resolve(values.root ?? join(scriptDir, '..'));
  const config = JSON.parse(
    readFileSync(resolve(values.config ?? join(scriptDir, 'forbidden-names.json')), 'utf8'),
  );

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

// `import.meta.url` ya viene con la ruta real; `argv[1]` puede llegar por un enlace simbólico o junction.
function isEntryPoint() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isEntryPoint()) main(process.argv.slice(2));

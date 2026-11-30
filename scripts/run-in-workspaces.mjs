// Corre un script de npm en todos los workspaces. Mientras no exista ninguno no hace nada, porque
// `npm run <script> --workspaces` falla con "No workspaces found" en ese caso.
// Falla cerrado: un patrón de `workspaces` que no entiende es un error, nunca "sin workspaces".
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hasPackageJson = (dir) => existsSync(join(dir, 'package.json'));

/** Solo se entienden carpetas exactas ("infra") y carpetas con comodín final ("apps/*"). */
function parsePattern(pattern) {
  const wildcard = pattern.endsWith('/*');
  const folder = wildcard ? pattern.slice(0, -2) : pattern;
  if (folder === '' || /[*?[\]{}!()]/.test(folder)) {
    throw new Error(`Unsupported workspaces pattern: ${pattern}`);
  }
  return { folder, wildcard };
}

function hasWorkspaces(root) {
  const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  if (!Array.isArray(workspaces) || workspaces.some((pattern) => typeof pattern !== 'string')) {
    throw new Error('Unsupported workspaces setting: package.json needs an array of patterns');
  }
  const patterns = workspaces.map(parsePattern); // se validan todos antes de buscar
  return patterns.some(({ folder, wildcard }) => {
    const base = join(root, folder);
    if (!wildcard) return hasPackageJson(base);
    if (!existsSync(base)) return false;
    return readdirSync(base, { withFileTypes: true }).some(
      (entry) => entry.isDirectory() && hasPackageJson(join(base, entry.name)),
    );
  });
}

/** Devuelve el código de salida: 0 si todos los workspaces pasan (o no hay ninguno). */
export function runInWorkspaces(script, root, { stdio = 'inherit' } = {}) {
  // El nombre va dentro de un comando de shell: solo se aceptan nombres simples de script.
  if (!/^[\w:-]+$/.test(script)) throw new Error(`Invalid script name: ${script}`);

  if (!hasWorkspaces(root)) {
    if (stdio === 'inherit') console.log(`No workspaces yet, skipping "${script}"`);
    return 0;
  }
  const run = spawnSync(`npm run ${script} --workspaces --if-present`, { cwd: root, shell: true, stdio });
  return run.status ?? 1;
}

/** Uso: `node run-in-workspaces.mjs <script> [raíz]`. Pone el código de salida. */
export function main([script = '', root = resolve(dirname(fileURLToPath(import.meta.url)), '..')]) {
  try {
    process.exitCode = runInWorkspaces(script, resolve(root));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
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

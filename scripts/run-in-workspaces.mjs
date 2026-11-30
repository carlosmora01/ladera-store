// Corre un script de npm en todos los workspaces. Mientras no exista ninguno no hace nada, porque
// `npm run <script> --workspaces` falla con "No workspaces found" en ese caso.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hasPackageJson = (dir) => existsSync(join(dir, 'package.json'));

// Lee los patrones de `workspaces` del package.json raíz ("apps/*" o una carpeta exacta).
function hasWorkspaces(root) {
  const { workspaces = [] } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return workspaces.some((pattern) => {
    if (!pattern.endsWith('/*')) return hasPackageJson(join(root, pattern));
    const base = join(root, pattern.slice(0, -2));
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  process.exitCode = runInWorkspaces(process.argv[2] ?? '', root);
}

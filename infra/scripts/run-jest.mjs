// Lanza Jest en modo ESM igual en Windows y Linux. `--experimental-vm-modules` hace falta para los
// módulos ES; su ExperimentalWarning se silencia para dejar la salida limpia. Va por NODE_OPTIONS para
// que también lo hereden los procesos de Jest. Jest se resuelve con Node, así que sirve aunque
// node_modules esté hoisted en la raíz del monorepo.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const jestBin = createRequire(import.meta.url).resolve('jest/bin/jest');
const nodeOptions = [
  process.env.NODE_OPTIONS,
  '--experimental-vm-modules',
  '--disable-warning=ExperimentalWarning',
]
  .filter(Boolean)
  .join(' ');

const run = spawnSync(process.execPath, [jestBin, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});
process.exitCode = run.status ?? 1;

// Activa los hooks versionados de .githooks (script `prepare`). Solo actúa en la raíz de un work tree de
// git; fuera de git, en un subdirectorio de otro repo o sin git instalado no hace nada y no falla.
import { execFileSync } from 'node:child_process';

try {
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
  const [inside, prefix] = execFileSync(
    'git',
    ['rev-parse', '--is-inside-work-tree', '--show-prefix'],
    options,
  ).split('\n');
  if (inside === 'true' && prefix === '') {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
  }
} catch {
  // sin git o fuera de un repositorio: no hay nada que configurar
}

import { statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { DeployConfigError } from './deploy-config.js';
import { FUNCTION_PARTS } from './names.js';

export interface LambdaAssets {
  /** Carpetas absolutas: cada una contiene el `index.mjs` de su función. */
  readonly api: string;
  readonly reconcile: string;
  readonly seed: string;
}

const ENTRY_FILE = 'index.mjs';
// La variable de entorno que apunta a los paquetes: es la que se nombra en el error.
const ASSETS_VARIABLE = 'LAMBDA_ASSETS_DIR';

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** Exige `<dir>/<función>/index.mjs` para las tres funciones antes de sintetizar. */
export function resolveLambdaAssets(dir: string): LambdaAssets {
  const root = resolve(dir);
  const missing = FUNCTION_PARTS.map((fn) => join(root, fn, ENTRY_FILE)).find((entry) => !isFile(entry));
  if (missing !== undefined) {
    // Ruta relativa y con `/`: el mensaje se lee igual en Windows, Linux y el CI.
    const shown = relative(process.cwd(), missing).split(sep).join('/');
    throw new DeployConfigError(
      `Missing Lambda bundle ${shown}: run "npm run bundle -w apps/api" or set ${ASSETS_VARIABLE}`,
      [ASSETS_VARIABLE],
    );
  }
  return { api: join(root, 'api'), reconcile: join(root, 'reconcile'), seed: join(root, 'seed') };
}

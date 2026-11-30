import type { ModuleImport } from './nest-app.types.js';

export function isModuleImport(candidate: unknown): candidate is ModuleImport {
  return typeof candidate === 'function' || (typeof candidate === 'object' && candidate !== null);
}

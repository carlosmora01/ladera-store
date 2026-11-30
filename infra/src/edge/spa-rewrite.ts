import { fileURLToPath } from 'node:url';

export const SPA_REWRITE_FUNCTION_PATH = fileURLToPath(new URL('./spa-rewrite.function.js', import.meta.url));

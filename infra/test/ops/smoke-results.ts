import type { SmokeResult } from '../../src/ops/smoke-checks.js';

/** Las siete comprobaciones de siempre, en orden. */
export const CHECK_NAMES = [
  'api health through CloudFront',
  'API 404 is not the SPA',
  'deep link serves the SPA',
  'home carries the security headers',
  'missing asset is not rewritten',
  'OpenAPI document is published',
  'API refuses calls that skip CloudFront',
];

export function resultNamed(results: readonly SmokeResult[], name: string): SmokeResult {
  const found = results.find((result) => result.name === name);
  if (found === undefined) throw new Error(`no result named ${name}`);
  return found;
}

export function failedNames(results: readonly SmokeResult[]): string[] {
  return results.filter((result) => !result.ok).map((result) => result.name);
}

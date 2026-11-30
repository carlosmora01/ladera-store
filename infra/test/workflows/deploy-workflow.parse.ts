import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect } from '@jest/globals';

export const read = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

// Quita los comentarios (YAML y shell): no cuentan para el orden ni para las búsquedas.
export function stripComments(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n');
}

export const workflow = stripComments(read('../../../.github/workflows/deploy.yml').replaceAll('\r\n', '\n'));

function indexOfCommand(text: string): number {
  const found = workflow.indexOf(text);
  expect(found).toBeGreaterThanOrEqual(0);
  return found;
}

export function expectInOrder(...texts: string[]): void {
  const positions = texts.map(indexOfCommand);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(new Set(positions).size).toBe(positions.length);
}

// Pasos del job: cada uno empieza en un `- ` con seis espacios de sangría.
const stepsText = workflow.slice(workflow.indexOf('\n    steps:\n'));
export const steps = stepsText.split(/\n(?= {6}- )/).slice(1);

export function stepRunning(command: string): string {
  const found = steps.find((step) => step.includes(command));
  if (found === undefined) throw new Error(`no step runs ${command}`);
  return found;
}

// El texto de `run:` de un paso: el resto de su línea y lo que sigue con más sangría que la clave.
export function runBlock(step: string): string {
  const lines = step.split('\n');
  const start = lines.findIndex((line) => /^\s*(- )?run:/.test(line));
  if (start < 0) return '';
  const keyIndent = lines[start]?.search(/\S/) ?? 0;
  const inline = (lines[start] ?? '').replace(/^\s*(- )?run:\s*[|>]?-?/, '');
  const block: string[] = [inline];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.search(/\S/) <= keyIndent) break;
    block.push(line);
  }
  return block.join('\n');
}

export function ifExpression(): string {
  const match = /\n {4}if: >-\n((?: {6}.*\n)+)/.exec(workflow);
  if (match?.[1] === undefined) throw new Error('the deploy job has no folded if');
  return match[1].replace(/\s+/g, ' ').trim();
}

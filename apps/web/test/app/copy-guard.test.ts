import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

const SRC = join(__dirname, '..', '..', 'src');
const PROMISES_AN_EMAIL = /por correo|te avisamos|te enviaremos|te escribiremos/i;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the copy', () => {
  it('never promises emails', () => {
    const files = sourceFiles(SRC);
    const offenders = files.flatMap((file) => {
      const lines = readFileSync(file, 'utf8').split('\n');
      return lines
        .map((line, index) => ({ line, number: index + 1 }))
        .filter(({ line }) => PROMISES_AN_EMAIL.test(line))
        .map(({ number }) => `${file.slice(SRC.length + 1)}:${number}`);
    });

    expect(files.length).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });
});

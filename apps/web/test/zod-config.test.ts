import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import '../src/zod-config';

describe('the Zod configuration', () => {
  it('keeps Zod off eval, which the CSP forbids', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('is the first thing main.tsx imports, before any schema is built', () => {
    const main = readFileSync(join(__dirname, '..', 'src', 'main.tsx'), 'utf8');
    const firstImport = main.split('\n').find((line) => line.startsWith('import'));

    expect(firstImport).toBe("import './zod-config';");
  });
});

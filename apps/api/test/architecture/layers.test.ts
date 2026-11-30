import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cruise } from 'dependency-cruiser';
import extractDepcruiseConfig from 'dependency-cruiser/config-utl/extract-depcruise-config';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

// Cada archivo del árbol de ejemplo es solo la lista de rutas que importa.
type SampleTree = Record<string, string[]>;

// Un árbol que respeta todas las capas: ninguna regla debe saltar.
const VALID_TREE: SampleTree = {
  'src/shared/domain/result.ts': [],
  'src/shared/application/ports/clock.port.ts': [],
  'src/modules/catalog/domain/catalog.errors.ts': ['../../../shared/domain/result.js'],
  'src/modules/catalog/domain/product.entity.ts': ['./catalog.errors.js', '../../../shared/domain/result.js'],
  'src/modules/catalog/application/ports/product-repository.port.ts': ['../../domain/product.entity.js'],
  'src/modules/catalog/application/use-cases/list-products.use-case.ts': [
    '../ports/product-repository.port.js',
    '../../../../shared/application/ports/clock.port.js',
  ],
  'src/modules/catalog/adapters/in/http/products.controller.ts': [
    '@nestjs/common',
    '../../../application/use-cases/list-products.use-case.js',
  ],
  'src/modules/catalog/catalog.wiring.ts': ['./application/use-cases/list-products.use-case.js'],
  'src/modules/catalog/catalog.module.ts': ['@nestjs/common', './adapters/in/http/products.controller.js'],
  'src/composition/container.ts': ['../modules/catalog/catalog.wiring.js'],
  'src/app.module.ts': ['@nestjs/common', './modules/catalog/catalog.module.js'],
  'src/entrypoints/lambda/api.handler.ts': ['../../app.module.js'],
  'src/main.ts': ['./app.module.js'],
};

interface RuleCase {
  rule: string;
  // Archivos que se agregan al árbol válido para romper solo esta regla.
  extraFiles: SampleTree;
  // Pares `desde -> hacia` que la regla debe señalar, y nada más.
  expected: string[];
}

const BROKEN_RULES: RuleCase[] = [
  {
    rule: 'domain-is-pure',
    extraFiles: { 'src/modules/checkout/domain/transaction.entity.ts': ['@nestjs/common'] },
    expected: ['src/modules/checkout/domain/transaction.entity.ts -> @nestjs/common'],
  },
  {
    rule: 'application-is-pure',
    extraFiles: { 'src/modules/checkout/application/use-cases/place-order.use-case.ts': ['node:crypto'] },
    expected: ['src/modules/checkout/application/use-cases/place-order.use-case.ts -> crypto'],
  },
  {
    rule: 'no-cross-module',
    extraFiles: {
      'src/modules/payments/adapters/out/gateway/http-gateway.api.ts': [
        '../../../../catalog/application/ports/product-repository.port.js',
      ],
    },
    expected: [
      'src/modules/payments/adapters/out/gateway/http-gateway.api.ts -> src/modules/catalog/application/ports/product-repository.port.ts',
    ],
  },
  {
    rule: 'wiring-only-from-composition',
    extraFiles: { 'src/entrypoints/lambda/seed.handler.ts': ['../../modules/catalog/catalog.wiring.js'] },
    expected: ['src/entrypoints/lambda/seed.handler.ts -> src/modules/catalog/catalog.wiring.ts'],
  },
  {
    rule: 'nest-modules-only-from-app-module',
    extraFiles: {
      'src/entrypoints/lambda/reconcile.handler.ts': ['../../modules/catalog/catalog.module.js'],
    },
    expected: ['src/entrypoints/lambda/reconcile.handler.ts -> src/modules/catalog/catalog.module.ts'],
  },
  {
    rule: 'no-junk-drawers',
    extraFiles: {
      'src/shared/utils/format-price.ts': [],
      'src/modules/catalog/adapters/in/http/product.dto.ts': ['../../../../../shared/utils/format-price.js'],
    },
    expected: ['src/modules/catalog/adapters/in/http/product.dto.ts -> src/shared/utils/format-price.ts'],
  },
  {
    rule: 'no-circular',
    extraFiles: {
      'src/shared/domain/money.value-object.ts': ['./currency.value-object.js'],
      'src/shared/domain/currency.value-object.ts': ['./money.value-object.js'],
    },
    // dependency-cruiser cuenta cada ciclo una sola vez.
    expected: ['src/shared/domain/currency.value-object.ts -> src/shared/domain/money.value-object.ts'],
  },
  {
    rule: 'shared-is-lower',
    extraFiles: {
      'src/shared/adapters/in/http/health.controller.ts': [
        '../../../../modules/catalog/domain/product.entity.js',
      ],
    },
    expected: [
      'src/shared/adapters/in/http/health.controller.ts -> src/modules/catalog/domain/product.entity.ts',
    ],
  },
];

const CONFIG_FILE = fileURLToPath(new URL('../../.dependency-cruiser.cjs', import.meta.url));

describe('layer rules (.dependency-cruiser.cjs)', () => {
  let workDir: string;
  let sampleCount = 0;

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'layers-'));
  });

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  /** Escribe el árbol de ejemplo en una carpeta temporal, lo analiza con las reglas reales y lista las violaciones. */
  async function violationsOf(tree: SampleTree): Promise<{ rule: string; edge: string }[]> {
    const root = join(workDir, `sample-${String(++sampleCount)}`);
    await mkdir(root, { recursive: true });
    await writeFile(
      join(root, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext' } }),
    );
    for (const [file, imports] of Object.entries(tree)) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      const source = [...imports.map((spec) => `import '${spec}';`), 'export {};', ''].join('\n');
      await writeFile(join(root, file), source);
    }

    const config = await extractDepcruiseConfig(CONFIG_FILE);
    const result = await cruise(['src'], {
      ...config.options,
      ruleSet: { forbidden: config.forbidden },
      validate: true,
      baseDir: root,
      tsConfig: { fileName: join(root, 'tsconfig.json') },
    });
    if (typeof result.output === 'string')
      throw new TypeError('dependency-cruiser answered text, not a result');
    return result.output.summary.violations.map((violation) => ({
      rule: violation.rule.name,
      edge: `${violation.from} -> ${violation.to}`,
    }));
  }

  it('accepts a tree that respects the layers', async () => {
    expect(await violationsOf(VALID_TREE)).toEqual([]);
  });

  it.each(BROKEN_RULES)(
    '$rule flags only the import that breaks it',
    async ({ rule, extraFiles, expected }) => {
      const violations = await violationsOf({ ...VALID_TREE, ...extraFiles });

      expect(violations.map((violation) => violation.rule)).toEqual(expected.map(() => rule));
      expect(violations.map((violation) => violation.edge).sort()).toEqual([...expected].sort());
    },
  );
});

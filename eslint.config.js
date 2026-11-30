import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const noEnum = {
  selector: 'TSEnumDeclaration',
  message: 'No enums: use a union of literals or an as const object.',
};

// Los imports de apps/web no llevan extensión `.ts` ni `.tsx`; solo `vite.config.ts` la necesita.
const noTsExtension = { regex: '\\.tsx?$', message: 'Import without the .ts or .tsx extension.' };

// `no-restricted-imports` de una capa de apps/web: cada patrón es una expresión regular sobre el import.
const layerImports = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns: [...patterns, noTsExtension] }],
});

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/coverage/',
    '**/cdk.out/',
    'docs/',
    '.superpowers/',
    'apps/web/src/adapters/http/generated/',
  ]),

  // Reglas de tamaño para todo el código.
  {
    rules: {
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },

  // JavaScript plano: scripts de la raíz y archivos de configuración.
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // TypeScript de los workspaces (apps/api, apps/web e infra).
  {
    files: ['apps/**/*.{ts,tsx}', 'infra/**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Los módulos de Nest son clases vacías con decorador.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      'no-restricted-syntax': ['error', noEnum],
    },
  },

  // apps/web: navegador, hooks de React y sin `import.meta` fuera de la composición.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Solo las dos reglas clásicas: las del compilador de la v7 se dejan fuera porque el código
      // portado del mockup asigna refs durante el render.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      'no-console': 'error',
      // Las opciones de una regla se reemplazan, no se suman: se repite el selector de `enum`.
      'no-restricted-syntax': [
        'error',
        noEnum,
        {
          selector: "MetaProperty[meta.name='import'][property.name='meta']",
          message: 'import.meta only belongs in src/main.tsx and vite.config.ts.',
        },
      ],
    },
  },
  {
    files: ['apps/web/src/main.tsx', 'apps/web/vite.config.ts'],
    rules: { 'no-restricted-syntax': ['error', noEnum] },
  },

  // Capas de apps/web (spec, «Capas»): un bloque por carpeta.
  {
    files: ['apps/web/src/**/*.{ts,tsx}', 'apps/web/test/**/*.{ts,tsx}'],
    rules: layerImports(),
  },
  {
    files: ['apps/web/src/domain/**/*.{ts,tsx}'],
    rules: layerImports(
      {
        regex: '^(react|react-dom|react-redux|react-router|zod)(/|$)|^@reduxjs/',
        message: 'domain is pure: no React, Redux, React Router or Zod.',
      },
      {
        regex: '(^|/)(ports|adapters|store|ui|app|config)(/|$)',
        message: 'domain cannot import from outside domain.',
      },
    ),
  },
  {
    files: ['apps/web/src/ports/**/*.{ts,tsx}'],
    rules: layerImports(
      { regex: '^[^./]', message: 'ports only imports from domain, not from packages.' },
      { regex: '^\\.\\./(?!domain(/|$))', message: 'ports only imports from domain.' },
    ),
  },
  {
    files: ['apps/web/src/store/**/*.{ts,tsx}'],
    rules: layerImports({
      regex: '(^|/)(adapters|ui|app)(/|$)',
      message: 'store receives the ports through extraArgument: it never imports adapters, ui or app.',
    }),
  },
  {
    files: ['apps/web/src/ui/**/*.{ts,tsx}'],
    rules: layerImports(
      {
        regex: '(^|/)(store|ports|adapters|app)(/|$)',
        message: 'ui is presentational: data by props, events by callbacks.',
      },
      { regex: '^(react-redux$|@reduxjs/)', message: 'ui does not talk to Redux.' },
    ),
  },
  {
    files: ['apps/web/src/app/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/app/build-ports.ts'],
    rules: layerImports({
      regex: '(^|/)adapters(/|$)',
      message: 'Only app/build-ports.ts and main.tsx import adapters.',
    }),
  },
);

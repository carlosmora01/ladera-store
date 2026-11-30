// Jest en CommonJS: @swc/jest compila TS y TSX a CommonJS. Sin `--experimental-vm-modules`, Jest carga
// todo como CommonJS aunque el paquete sea `"type": "module"` (eso solo lo usa Vite).
const swcOptions = {
  jsc: {
    parser: { syntax: 'typescript', tsx: true },
    transform: { react: { runtime: 'automatic' } },
  },
  module: { type: 'commonjs' },
};

// Paquetes que solo publican ESM (`cookie-es` en archivos `.mjs`): se compilan con swc. Si Jest muestra
// `Cannot use import statement outside a module` para otro paquete, se agrega a la lista.
const esmOnlyDependencies = ['react-router', '@remix-run', 'cookie-es'];

export default {
  testEnvironment: 'jest-fixed-jsdom',
  transform: {
    '^.+\\.tsx?$': ['@swc/jest', swcOptions],
    '[\\\\/]node_modules[\\\\/].+\\.m?js$': [
      '@swc/jest',
      {
        // React Router pregunta por `import.meta.hot` (HMR de Vite), que en CommonJS no existe.
        jsc: {
          parser: { syntax: 'ecmascript' },
          transform: { optimizer: { globals: { vars: { 'import.meta.hot': 'undefined' } } } },
        },
        module: { type: 'commonjs' },
      },
    ],
  },
  transformIgnorePatterns: [`/node_modules/(?!(?:.*/)?(?:${esmOnlyDependencies.join('|')})/)`],
  // Los CSS Modules devuelven el nombre de la clase tal cual.
  moduleNameMapper: { '\\.css$': 'identity-obj-proxy' },
  setupFilesAfterEnv: ['<rootDir>/test/setup-tests.ts'],
  testMatch: ['<rootDir>/test/**/*.test.{ts,tsx}'],
  coverageProvider: 'v8',
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/main.tsx',
    '!src/**/*.d.ts',
    '!src/adapters/http/generated/**',
  ],
  coverageThreshold: {
    global: { lines: 80, branches: 80, functions: 80, statements: 80 },
  },
};

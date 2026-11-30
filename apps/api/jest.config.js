// Jest en modo ESM: @swc/jest compila los .ts a módulos ES y sin metadatos de decoradores.
const swcOptions = {
  jsc: {
    parser: { syntax: 'typescript', decorators: true },
    transform: { legacyDecorator: true, decoratorMetadata: false },
  },
  module: { type: 'es6' },
};

// Paquetes que solo publican ESM pero los carga con `require` código CommonJS de Fastify y de
// `@fastify/static`. Antes de Node 24.9 Jest no puede hacer `require` de ESM; compilarlos con swc funciona
// en cualquier versión.
const esmOnlyDependencies = ['path-to-regexp', 'cookie', 'content-disposition'];

export default {
  transform: {
    '^.+\\.ts$': ['@swc/jest', swcOptions],
    '[\\\\/]node_modules[\\\\/].+\\.js$': ['@swc/jest', { jsc: { parser: { syntax: 'ecmascript' } } }],
  },
  transformIgnorePatterns: [`/node_modules/(?!(?:.*/)?(?:${esmOnlyDependencies.join('|')})/)`],
  extensionsToTreatAsEsm: ['.ts'],
  // Los imports relativos llevan extensión `.js`; Jest los resuelve al archivo `.ts`.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  // DynamoDB Local en Docker para las suites de DynamoDB: el mismo archivo lo arranca y lo apaga.
  globalSetup: '<rootDir>/test/support/dynamodb-local.ts',
  globalTeardown: '<rootDir>/test/support/dynamodb-local.ts',
  coverageProvider: 'v8',
  // Los puertos son solo tipos: no tienen código que cubrir.
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/**/*.port.ts'],
  coverageThreshold: {
    global: { lines: 80, branches: 80, functions: 80, statements: 80 },
  },
};

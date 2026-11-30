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
  // La prueba de humo del paquete necesita `dist/`: corre con `npm run test:bundle` (jest.bundle.config.js).
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/test/bundle/'],
  // DynamoDB Local en Docker para las suites de DynamoDB.
  globalSetup: '<rootDir>/test/support/dynamodb-local.ts',
  globalTeardown: '<rootDir>/test/support/dynamodb-local.teardown.ts',
  coverageProvider: 'v8',
  // Los puertos casi solo declaran tipos y los `*.types.ts` solo tipos; lo que traen en ejecución se prueba aparte.
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/**/*.port.ts', '!src/**/*.types.ts'],
  coverageThreshold: {
    global: { lines: 80, branches: 80, functions: 80, statements: 80 },
  },
};

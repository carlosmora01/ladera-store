// Jest en modo ESM: @swc/jest compila los .ts a módulos ES. Sin decoradores ni dependencias solo-ESM.
export default {
  transform: {
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: { parser: { syntax: 'typescript' } },
        module: { type: 'es6' },
      },
    ],
  },
  extensionsToTreatAsEsm: ['.ts'],
  // Los imports relativos llevan extensión `.js`; Jest los resuelve al archivo `.ts`.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  coverageProvider: 'v8',
  collectCoverageFrom: ['src/**/*.ts'],
  coverageThreshold: {
    global: { lines: 80, branches: 80, functions: 80, statements: 80 },
  },
  // Sintetizar una pila y arrancar procesos con tsx es lento con la máquina cargada.
  testTimeout: 120_000,
};

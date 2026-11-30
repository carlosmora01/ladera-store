// Solo la prueba de humo del paquete de esbuild, después de `npm run bundle`; no necesita DynamoDB Local.
import base from './jest.config.js';

export default {
  transform: base.transform,
  transformIgnorePatterns: base.transformIgnorePatterns,
  extensionsToTreatAsEsm: base.extensionsToTreatAsEsm,
  moduleNameMapper: base.moduleNameMapper,
  testMatch: ['<rootDir>/test/bundle/**/*.test.ts'],
};

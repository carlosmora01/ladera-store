// Reglas de capas del API. Las comprueba `npm run depcruise` (y el CI); romper una no se negocia, se rediseña.
// Las rutas son relativas a `apps/api` y `$1` repite lo que capturó el primer grupo de `from`.
const LAYERED = '^src/(modules/[^/]+|shared)';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'domain solo importa su propia capa y shared/domain: nada de Nest, AWS, Zod ni node:*.',
      severity: 'error',
      from: { path: `${LAYERED}/domain/` },
      to: { pathNot: ['^src/shared/domain/', '^src/$1/domain/'] },
    },
    {
      name: 'application-is-pure',
      comment:
        'application solo importa domain, shared/domain y shared/application: nada de node_modules ni node:*.',
      severity: 'error',
      from: { path: `${LAYERED}/application/` },
      to: {
        pathNot: [
          '^src/shared/domain/',
          '^src/shared/application/',
          '^src/$1/domain/',
          '^src/$1/application/',
        ],
      },
    },
    {
      name: 'no-cross-module',
      comment:
        'Un módulo no importa a otro: lo que necesita lo declara como puerto y la composición lo conecta.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/[^/]+/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'wiring-only-from-composition',
      comment: 'Solo src/composition/ importa los *.wiring.ts.',
      severity: 'error',
      from: { pathNot: '^src/composition/' },
      to: { path: '^src/.*\\.wiring\\.ts$' },
    },
    {
      name: 'nest-modules-only-from-app-module',
      comment:
        'Solo src/app.module.ts importa los *.module.ts (los puntos de entrada importan app.module.ts).',
      severity: 'error',
      from: { pathNot: '^src/app\\.module\\.ts$' },
      to: { path: '^src/.*\\.module\\.ts$', pathNot: '^src/app\\.module\\.ts$' },
    },
    {
      name: 'no-junk-drawers',
      comment:
        'Sin carpetas utils, helpers ni common: cada archivo dice su papel con el sufijo de su nombre.',
      severity: 'error',
      from: {},
      to: { path: ['^src/(utils|helpers|common)/', '^src/.+/(utils|helpers|common)/'] },
    },
    {
      name: 'no-circular',
      comment: 'Sin dependencias circulares.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'shared-is-lower',
      comment:
        'shared nunca importa hacia arriba: ni módulos, ni composición, ni puntos de entrada, ni app.module.ts.',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: ['^src/modules/', '^src/composition/', '^src/entrypoints/', '^src/app\\.module\\.ts$'] },
    },
  ],
  options: {
    // Los paquetes de npm se ven como destino, pero no se recorren por dentro.
    doNotFollow: { path: 'node_modules' },
    // Cuentan también los imports que solo son de tipos.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};

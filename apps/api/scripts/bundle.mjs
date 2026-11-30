// Empaqueta las tres funciones Lambda con esbuild: dist/<función>/index.mjs (ESM, Node 24).
import { rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = `${root}dist`;
const MAX_BUNDLE_BYTES = 5 * 1024 * 1024;

const entryPoints = {
  'api/index': 'src/entrypoints/lambda/api.handler.ts',
  'reconcile/index': 'src/entrypoints/lambda/reconcile.handler.ts',
  'seed/index': 'src/entrypoints/lambda/seed.handler.ts',
};

// Paquetes que Nest y Fastify cargan a pedido y estas funciones nunca usan.
const external = [
  '@nestjs/microservices',
  '@nestjs/microservices/*',
  '@nestjs/websockets',
  '@nestjs/websockets/*',
  'class-transformer',
  'class-transformer/*',
  'class-validator',
  '@fastify/static',
  '@fastify/view',
  '@fastify/multipart',
  '@nestjs/platform-express',
];

await rm(outdir, { recursive: true, force: true });
const result = await build({
  absWorkingDir: root,
  entryPoints,
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  minify: true,
  sourcemap: true,
  metafile: true,
  logLevel: 'warning',
  external,
  // Algunas dependencias son CommonJS y llaman a `require`; en un módulo ES hay que crearlo.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

let tooBig = false;
for (const name of Object.keys(entryPoints)) {
  const file = `${outdir}/${name}.mjs`;
  const { size } = await stat(file);
  tooBig ||= size > MAX_BUNDLE_BYTES;
  console.log(`${name}.mjs ${(size / 1024 / 1024).toFixed(2)} MB`);
}
if (result.errors.length > 0 || tooBig) {
  console.error(tooBig ? 'A bundle is over the 5 MB budget.' : 'esbuild reported errors.');
  process.exitCode = 1;
}

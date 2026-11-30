import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

import { parseWebConfig } from './src/config/web-config.ts';

const resolvePackageFile = createRequire(import.meta.url).resolve;

/** Publica Swagger UI en `/docs/`, en el mismo origen del API: sin CORS ni terceros. */
const swaggerUi = (): Plugin => ({
  name: 'swagger-ui',
  apply: 'build',
  generateBundle() {
    for (const file of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
      const source = readFileSync(resolvePackageFile(`swagger-ui-dist/${file}`), 'utf8');
      this.emitFile({ type: 'asset', fileName: `docs/${file}`, source });
    }
  },
});

export default defineConfig(({ command, mode }) => {
  // Un build con la configuración incompleta o insegura falla aquí, nombrando las variables.
  if (command === 'build') parseWebConfig(loadEnv(mode, import.meta.dirname, 'VITE_'), mode);

  return {
    plugins: [react(), swaggerUi()],
    server: {
      // En desarrollo, `/api` va al API local (`npm run dev` en apps/api).
      proxy: { '/api': 'http://localhost:3000' },
    },
    preview: { port: 4173 },
    build: {
      sourcemap: true,
      // La CSP no admite `data:`: ningún recurso se convierte en URL de datos.
      assetsInlineLimit: 0,
      // Silencia el aviso de tiempos de plugins de Rolldown.
      rolldownOptions: { checks: { bundlerTimings: false } },
    },
  };
});

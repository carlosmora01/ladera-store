import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

import { parseWebConfig } from './src/config/web-config.ts';

export default defineConfig(({ command, mode }) => {
  // Un build con la configuración incompleta o insegura falla aquí, nombrando las variables.
  if (command === 'build') parseWebConfig(loadEnv(mode, import.meta.dirname, 'VITE_'), mode);

  return {
    plugins: [react()],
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

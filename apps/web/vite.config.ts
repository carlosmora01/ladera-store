import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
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
});

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Served by the website at /apps/seal-generator/ (see server/app.js)
export default defineConfig({
  base: '/apps/seal-generator/',
  plugins: [react(), tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 2500 },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});

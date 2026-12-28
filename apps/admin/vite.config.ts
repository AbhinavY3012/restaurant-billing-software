import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  base: process.env.VITE_ADMIN_BASE_PATH || './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@billing/shared-types': path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@billing/validation': path.resolve(__dirname, '../../packages/validation/src/index.ts'),
    },
  },
  server: {
    port: 5181,
    proxy: {
      '/api/v1': {
        target: 'http://localhost:4100',
        changeOrigin: true,
      },
    },
  },
});

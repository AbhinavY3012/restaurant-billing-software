import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

// Supports both root ('/') and subdirectory ('/billing/') deployments via VITE_BASE_PATH
const basePath = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@billing/billing-engine': path.resolve(__dirname, '../../packages/billing-engine/src/index.ts'),
      '@billing/printer-core': path.resolve(__dirname, '../../packages/printer-core/src/index.ts'),
      '@billing/shared-types': path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@billing/validation': path.resolve(__dirname, '../../packages/validation/src/index.ts'),
    },
  },
  server: {
    port: 5180,
    proxy: {
      '/api/v1': {
        target: 'http://localhost:4100',
        changeOrigin: true,
      },
      '/ws/billing': {
        target: 'ws://localhost:4100',
        ws: true,
      },
    },
  },
});

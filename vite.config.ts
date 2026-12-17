import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
    proxy: {
      // Merkez PostgREST CORS yalnızca retailex.app — lokal / Tauri dev için proxy
      '/merkez-api': {
        target: 'https://api.retailex.app',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/merkez-api/, '/merkez'),
      },
      '/crm-api': {
        target: 'https://crm.exfinpdks.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/crm-api/, '/api'),
      },
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});

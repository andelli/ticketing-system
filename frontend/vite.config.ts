import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:4000';
const hmrHost = process.env.VITE_HMR_HOST;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['its.andeli.my.id', '.andeli.my.id', 'localhost', '127.0.0.1'],
    hmr: hmrHost
      ? { host: hmrHost, clientPort: 443, protocol: 'wss' }
      : undefined,
    proxy: {
      '/api': { target: proxyTarget, changeOrigin: true },
      '/uploads': { target: proxyTarget, changeOrigin: true },
    },
  },
});

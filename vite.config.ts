import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(`ga-1.0-${new Date().toISOString().slice(0, 10)}`),
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
  worker: {
    format: 'es',
  },
});

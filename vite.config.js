import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// BASE_PATH is "/gamenight/" for GitHub Pages (set by the deploy workflow) and
// "/" for local development and for a Capacitor build.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        tv: resolve(import.meta.dirname, 'tv/index.html'),
        dev: resolve(import.meta.dirname, 'dev.html'),
      },
    },
  },
  server: { host: true },
});

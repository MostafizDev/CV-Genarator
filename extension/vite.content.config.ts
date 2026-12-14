import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The content script is built separately from the side panel and service worker because
// Chrome loads content scripts as classic scripts: it must be one self-contained file with
// no import/export statements, which a shared multi-entry build can't guarantee.
export default defineConfig(({ mode }) => ({
  build: {
    outDir: 'dist',
    emptyOutDir: false, // the main build (vite.config.ts) owns cleaning dist/
    copyPublicDir: false,
    sourcemap: mode === 'development' ? 'inline' : false,
    lib: {
      entry: resolve(import.meta.dirname, 'src/content/index.ts'),
      formats: ['iife'],
      name: 'backedstoryContent',
      fileName: () => 'content.js',
    },
  },
}));

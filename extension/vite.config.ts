import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { buildManifest } from './manifest.config.ts';

// Builds the extension into dist/ (load that folder via chrome://extensions -> Load unpacked).
//
// The Backedstory backend URL is fixed at build time: it is compiled into the service
// worker and written into the manifest's host_permissions, so the extension can only ever
// talk to linkedin.com and that one origin. Set it with BACKEDSTORY_API_URL (environment or
// extension/.env); it defaults to the local dev backend.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, import.meta.dirname, 'BACKEDSTORY_'), ...process.env };
  const apiOrigin = parseOrigin('BACKEDSTORY_API_URL', env.BACKEDSTORY_API_URL || 'http://localhost:8000');
  // The web app the Profile menu opens (profile, settings, tracker). In development it is the
  // Vite dev server; in a deployment the backend serves it from the same origin as the API.
  const appOrigin = parseOrigin(
    'BACKEDSTORY_APP_URL',
    env.BACKEDSTORY_APP_URL || (apiOrigin === 'http://localhost:8000' ? 'http://localhost:5173' : apiOrigin),
  );

  return {
    plugins: [react(), manifestPlugin(apiOrigin, appOrigin), cleanStaleAssets()],
    resolve: {
      // The panel reuses components from frontend/src. Resolve their packages from this
      // package (one React copy; builds without frontend/node_modules installed).
      dedupe: ['react', 'react-dom', 'lucide-react'],
    },
    define: {
      __API_ORIGIN__: JSON.stringify(apiOrigin),
      __APP_ORIGIN__: JSON.stringify(appOrigin),
    },
    build: {
      outDir: 'dist',
      // Not emptied: dist/content.js comes from the separate content-script build
      // (vite.content.config.ts). cleanStaleAssets() removes old hashed files instead.
      emptyOutDir: false,
      // Extension pages run under a strict CSP; keep Vite from injecting inline helpers.
      modulePreload: { polyfill: false },
      sourcemap: mode === 'development' ? 'inline' : false,
      rollupOptions: {
        input: {
          sidepanel: resolve(import.meta.dirname, 'sidepanel.html'),
          background: resolve(import.meta.dirname, 'src/background/index.ts'),
        },
        output: {
          // The manifest points at background.js by name, so it must not be hashed.
          entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
        },
      },
    },
  };
});

function parseOrigin(name: string, raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} is not a valid URL: ${raw}`);
  }
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    throw new Error(`${name} must use https:// (plain http:// is only allowed for localhost).`);
  }
  return url.origin;
}

function cleanStaleAssets(): Plugin {
  return {
    name: 'backedstory-clean-assets',
    apply: 'build',
    buildStart() {
      rmSync(resolve(import.meta.dirname, 'dist/assets'), { recursive: true, force: true });
    },
  };
}

function manifestPlugin(apiOrigin: string, appOrigin: string): Plugin {
  return {
    name: 'backedstory-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify(buildManifest(apiOrigin, appOrigin), null, 2),
      });
    },
  };
}

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Serves node_modules/@mediapipe/tasks-vision/wasm under <base>/mediapipe/wasm/ in dev
 * and copies it into dist/mediapipe/wasm/ during build so GitHub Pages is 100% self-hosted
 * without committing multi-megabyte WASM binaries to git.
 */
function mediapipeWasmPlugin(): Plugin {
  const wasmSrcDir = resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
  let outDir = resolve(__dirname, 'dist');
  let base = '/';

  return {
    name: 'mediapipe-wasm-self-host',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `${base}mediapipe/wasm/`;
        if (!req.url || !req.url.startsWith(prefix)) {
          next();
          return;
        }
        const fileName = req.url.slice(prefix.length).split('?')[0];
        if (!fileName || fileName.includes('..') || fileName.includes('/')) {
          next();
          return;
        }
        const filePath = join(wasmSrcDir, fileName);
        if (!existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader(
          'Content-Type',
          fileName.endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8',
        );
        res.end(readFileSync(filePath));
      });
    },
    closeBundle() {
      if (!existsSync(wasmSrcDir)) return;
      const destDir = join(outDir, 'mediapipe/wasm');
      mkdirSync(destDir, { recursive: true });
      for (const file of readdirSync(wasmSrcDir)) {
        if (file.endsWith('.wasm') || file.endsWith('.js')) {
          copyFileSync(join(wasmSrcDir, file), join(destDir, file));
        }
      }
    },
  };
}

/**
 * CS diagnosis is company-only and never committed: the real panel lives in src/internal/
 * (git-ignored). When that folder exists and CS mode is on (local dev server, or a build with
 * VITE_ENABLE_CS_MODE=true), the CsDiagnosisSlot stand-in is swapped for it. Otherwise the slot
 * renders nothing. scripts/check-public-bundle.mjs fails a public build if any CS text ships.
 */
function companyOnlyCsPlugin(csModeEnabled: boolean): Plugin {
  const slot = resolve(__dirname, 'src/components/CsDiagnosisSlot.tsx');
  const internal = resolve(__dirname, 'src/internal/CsDiagnosisPanel.tsx');
  const useInternal = csModeEnabled && existsSync(internal);
  return {
    name: 'company-only-cs',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!useInternal || !source.includes('CsDiagnosisSlot')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved?.id === slot ? internal : null;
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  base:
    process.env.VITE_BASE_PATH ??
    (command === 'build' ? '/KakaoTalkThemeStudio/' : '/'),
  plugins: [
    // Local dev server always has CS mode; builds only with VITE_ENABLE_CS_MODE=true.
    companyOnlyCsPlugin(
      command === 'serve' ||
        (process.env.VITE_ENABLE_CS_MODE ?? loadEnv(mode, __dirname, 'VITE_').VITE_ENABLE_CS_MODE) === 'true',
    ),
    react(),
    tailwindcss(),
    mediapipeWasmPlugin(),
  ],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-dom/client', 'zustand'],
          'vendor-archive': ['jszip', 'fast-xml-parser'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
}));

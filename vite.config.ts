import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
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

export default defineConfig(({ command }) => ({
  base:
    process.env.VITE_BASE_PATH ??
    (command === 'build' ? '/KakaoTalkThemeStudio/' : '/'),
  plugins: [react(), tailwindcss(), mediapipeWasmPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand'],
          'vendor-archive': ['jszip', 'fast-xml-parser'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
}));

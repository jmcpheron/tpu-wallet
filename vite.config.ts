import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  // Relative asset paths, so the build works from any sub-path: a GitHub Pages
  // project site, a Vercel domain, or a folder opened through a static server.
  base: './',
  worker: { format: 'es' },
  // The kernel finds its .wasm relative to its own module; pre-bundling moves the module.
  optimizeDeps: { exclude: ['manifold-3d'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    // One page per model.
    rollupOptions: { input: { index: page('index.html'), pot: page('pot.html') } },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});

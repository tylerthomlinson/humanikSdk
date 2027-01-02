import { defineConfig } from 'tsup';

// ES modules and CommonJS, each with its own types and source maps (docs/packaging.md). The
// "use client" banner tells Next.js these are client hooks; react stays a peer, never bundled.
export default defineConfig({
  entry: { index: 'src/index.ts', 'embedded/index': 'src/embedded/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2022',
  external: ['react'],
  banner: { js: '"use client";' },
});

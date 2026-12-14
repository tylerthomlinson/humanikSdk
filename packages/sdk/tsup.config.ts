import { defineConfig } from 'tsup';

// Builds ES modules and CommonJS, each with its own types and source maps (docs/packaging.md).
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'server/index': 'src/server/index.ts',
    'server/next': 'src/server/adapters/next.ts',
    'server/express': 'src/server/adapters/express.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2022',
});

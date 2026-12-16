import { defineConfig } from 'vitest/config';

// The hooks run in a browser, so their tests run in jsdom.
export default defineConfig({
  test: { environment: 'jsdom' },
});

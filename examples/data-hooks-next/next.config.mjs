import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * `npm run dev` uses the published packages. `npm run dev:local-source` (HUMANIK_LOCAL_SOURCE=1)
 * builds against the TypeScript in this repo's packages/, to try a change before it is released.
 */
const localSource = process.env.HUMANIK_LOCAL_SOURCE === '1';

/** @type {import('next').NextConfig} */
const config = {
  webpack(webpackConfig) {
    if (localSource) {
      const pkg = (p) => path.resolve(here, '../../packages', p);
      webpackConfig.resolve.alias = {
        ...webpackConfig.resolve.alias,
        '@humanikio/sdk/server/next$': pkg('sdk/src/server/adapters/next.ts'),
        '@humanikio/sdk/server$': pkg('sdk/src/server/index.ts'),
        '@humanikio/sdk$': pkg('sdk/src/index.ts'),
        '@humanikio/react$': pkg('react/src/index.ts'),
      };
      // The packages import their own files as ./x.js, as Node ESM requires.
      webpackConfig.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] };
    }
    return webpackConfig;
  },
};

export default config;

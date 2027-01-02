# Packaging: what customers get from npm

We write TypeScript. Customers' projects may be plain JavaScript, use another `tsconfig`, or run
on Bun, Deno or an edge runtime, so they never compile our code. Each package ships compiled
JavaScript to run, types for their editor, and our TypeScript to read. This matches what
`@anthropic-ai/sdk` publishes (checked 2026-12-11 on version 1.20.0).

## Contents of each package

| Path | What | Used by |
| --- | --- | --- |
| `dist/index.js` | ES module build | `import` |
| `dist/index.cjs` | CommonJS build | `require()` |
| `dist/index.d.ts`, `dist/index.d.cts` | types for each build | the editor and `tsc` |
| `dist/*.map` | source maps | stack traces and debuggers, mapped to `src/` |
| `src/**/*.ts` | the original source (tests left out) | "go to definition" |
| `README.md`, `LICENSE`, `CHANGELOG.md` | | npm page |

## How it is built

`tsup` builds both formats and both type files in one step:

```
tsup src/index.ts --format esm,cjs --dts --sourcemap --clean
```

`package.json` points each way in to the right file:

```json
{
  "type": "module",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
      "require": { "types": "./dist/index.d.cts", "default": "./dist/index.cjs" }
    }
  },
  "files": ["dist", "src", "!src/**/*.test.ts"],
  "sideEffects": false
}
```

`@humanikio/sdk` has four ways in, each its own built entry and `exports` key:

| Import | Entry | Built as |
| --- | --- | --- |
| `@humanikio/sdk` | `src/index.ts` | `dist/index.*` |
| `@humanikio/sdk/server` | `src/server/index.ts` | `dist/server/index.*` |
| `@humanikio/sdk/server/next` | `src/server/adapters/next.ts` | `dist/server/next.*` |
| `@humanikio/sdk/server/express` | `src/server/adapters/express.ts` | `dist/server/express.*` |

`typesVersions` maps the subpaths too, for projects still on TypeScript's old `node10`
resolution, which ignores `exports`.

Each `exports` key has the same `import` / `require` / `types` shape as `"."` above. A subpath that
is never imported is never loaded, so a customer using only the client carries none of the handler.

`@humanikio/react` has two: `@humanikio/react` (`src/index.ts`) and `@humanikio/react/embedded`
(`src/embedded/index.ts`, the ready-made components). It adds a `"use client"` banner to its builds so Next.js treats the hooks as client
code. `react` is a peer dependency, never bundled.

## Checks before a release

- `npx publint` and `npx @arethetypeswrong/cli --pack` pass for every package (both catch
  `exports` mistakes that only show up in a customer's project).
- `npm pack --dry-run` lists only the files above.
- A smoke test imports each package with `import` and with `require()` on Node 20 and 22.

# humanikSdk

[![CI](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml/badge.svg)](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml)

TypeScript SDKs for putting a huma in your own app through HumaChat.
Source: [github.com/tylerthomlinson/humanikSdk](https://github.com/tylerthomlinson/humanikSdk) · MIT · npm scope `@humanikio`

| Package | Folder | Runs | Does |
| --- | --- | --- | --- |
| `@humanikio/sdk` | `packages/sdk` | server | Typed client for the Humanik API: HumaChat apps (DM, threads, send, wait for the answer, stop), namespaces (tables, rows, search, SQL with `params`), typed errors, retries |
| `@humanikio/sdk/server` | `packages/sdk/src/server` | server | `createHumaChatHandler`: one route for your app, with per-user thread ownership, limits and a context line. Adapters at `/server/next` and `/server/express` |
| `@humanikio/react` | `packages/react` | browser | `useHumaChat`: messages, send, stop, status, threads |

The flow: browser (`@humanikio/react`) → your route (`@humanikio/sdk/server`) → Humanik API (`@humanikio/sdk`).
The API key stays on the server.

## State

Both packages are on npm at 0.1.0 (published 2026-12-16 with provenance, by the Changesets
workflow in `.github/workflows/release.yml`). TradeStep StepBot runs on them in production. What v1 ships: [docs/specs/v1.md](docs/specs/v1.md)
(approved). The namespaces client (0.2.0): [docs/specs/namespaces.md](docs/specs/namespaces.md). How we develop and release: [docs/](docs/README.md). API reference the client
follows: `humanikDocs/openapi/humachat.yaml` and
`humanikDocs/content/docs/humachat/apps.mdx`; for namespaces, `humanikDocs/openapi/namespaces.yaml`.

## Develop

```bash
npm install
npm run typecheck
npm run build
```

## CI and releases

CI (`.github/workflows/ci.yml`) runs typecheck, tests, build, `publint` and `attw` on Node 20
and 22 for every PR and push to main, and is required to pass before a merge. Releasing is
Changesets: a changeset file in the PR, a "Version Packages" PR on main, and a publish to npm
when it merges — see [docs/releasing.md](docs/releasing.md).

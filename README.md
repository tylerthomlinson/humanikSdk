# humanikSdk

[![CI](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml/badge.svg)](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml)

TypeScript SDKs for putting a huma in your own app through HumaChat.
Source: [github.com/tylerthomlinson/humanikSdk](https://github.com/tylerthomlinson/humanikSdk) · MIT · npm scope `@humanikio`

| Package | Folder | Runs | Does |
| --- | --- | --- | --- |
| `@humanikio/sdk` | `packages/sdk` | server | Typed client for the Humanik API: HumaChat apps (DM, group chats, threads, send with files, wait for the answer, stop), namespaces (tables, rows, search, SQL with `params`), typed errors, retries |
| `@humanikio/sdk/server` | `packages/sdk/src/server` | server | `createHumaChatHandler`: one route for your app, with per-user thread ownership, limits and a context line. `createHumaGroupHandler` for group chats, `createDataHandler` for named queries. Adapters at `/server/next` and `/server/express` |
| `@humanikio/react` | `packages/react` | browser | Hooks: `useHumaChat`, `useHumaThreads`, `useHumaGroups`, `useHumaGroup`, `useFileTray`, `useQuery`, `useMutation`. `GroupAvatar` and the single faces |

The flow: browser (`@humanikio/react`) → your route (`@humanikio/sdk/server`) → Humanik API (`@humanikio/sdk`).
The API key stays on the server.

## State

[![@humanikio/sdk on npm](https://img.shields.io/npm/v/@humanikio/sdk?label=%40humanikio%2Fsdk)](https://www.npmjs.com/package/@humanikio/sdk)
[![@humanikio/react on npm](https://img.shields.io/npm/v/@humanikio/react?label=%40humanikio%2Freact)](https://www.npmjs.com/package/@humanikio/react)

Both packages are published to npm with provenance, by the Changesets workflow in
`.github/workflows/release.yml`, and run in production apps. What each part does and why:
[docs/specs/](docs/README.md). How we develop and release, with
[every place to update on a release](docs/releasing.md#every-place-to-update): [docs/](docs/README.md). API reference the client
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

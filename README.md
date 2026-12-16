# humanikSdk

[![CI](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml/badge.svg)](https://github.com/tylerthomlinson/humanikSdk/actions/workflows/ci.yml)

TypeScript SDKs for putting a huma in your own app through HumaChat.
Source: [github.com/tylerthomlinson/humanikSdk](https://github.com/tylerthomlinson/humanikSdk) · MIT · npm scope `@humanikio`

| Package | Folder | Runs | Does |
| --- | --- | --- | --- |
| `@humanikio/sdk` | `packages/sdk` | server | Typed client for the Humanik API: HumaChat apps first (DM, threads, send, wait for the answer, stop), typed errors, retries |
| `@humanikio/sdk/server` | `packages/sdk/src/server` | server | `createHumaChatHandler`: one route for your app, with per-user thread ownership, limits and a context line. Adapters at `/server/next` and `/server/express` |
| `@humanikio/react` | `packages/react` | browser | `useHumaChat`: messages, send, stop, status, threads |

The flow: browser (`@humanikio/react`) → your route (`@humanikio/sdk/server`) → Humanik API (`@humanikio/sdk`).
The API key stays on the server.

## State

The `@humanikio/sdk` client and the `@humanikio/sdk/server` route handler are built and tested
(97 tests against a fake API, live-accepted with TradeStep StepBot); `@humanikio/react` is the
next part. Not on npm yet — first release 0.1.0, behind the Changesets workflow in
`.github/workflows/release.yml`. What v1 ships: [docs/specs/v1.md](docs/specs/v1.md)
(approved). How we develop and release: [docs/](docs/README.md). API reference the client
follows: `humanikDocs/openapi/humachat.yaml` and
`humanikDocs/content/docs/humachat/apps.mdx`.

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

# humanikSdk

TypeScript SDKs for putting a huma in your own app through HumaChat.

| Package | Folder | Runs | Does |
| --- | --- | --- | --- |
| `@humanik/sdk` | `packages/sdk` | server | Typed client for the Humanik API: HumaChat apps first (DM, threads, send, wait for the answer, stop), typed errors, retries |
| `@humanik/sdk/server` | `packages/sdk/src/server` | server | `createHumaChatHandler`: one route for your app, with per-user thread ownership, limits and a context line. Adapters at `/server/next` and `/server/express` |
| `@humanik/react` | `packages/react` | browser | `useHumaChat`: messages, send, stop, status, threads |

The flow: browser (`@humanik/react`) → your route (`@humanik/sdk/server`) → Humanik API (`@humanik/sdk`).
The API key stays on the server.

## State

Scaffold only (2026-12-11). What v1 ships: [docs/specs/v1.md](docs/specs/v1.md) (draft, in review).
How we develop and release: [docs/](docs/README.md). Project state: humanikLocalDev
`workspace/ongoingProjects/humanikSdks/`. API reference the client follows:
`humanikDocs/openapi/humachat.yaml` and `humanikDocs/content/docs/humachat/apps.mdx`.

## Develop

```bash
npm install
npm run typecheck
npm run build
```

# Developing

## Layout

```
humanikSdk/
  CLAUDE.md            rules for agents working here
  docs/                these pages
  packages/
    sdk/               @humanikio/sdk     server client for the Humanik API
                       @humanikio/sdk/server (+ /next, /express)  route handler, in sdk/src/server/
    react/             @humanikio/react   hooks (talks only to the handler's routes)
```

One repo, two packages, npm workspaces. The route handler lives inside `@humanikio/sdk` as the
`/server` subpath: it adds no dependencies, and one version is simpler than two kept in step.
`@humanikio/react` is separate because it runs in the browser with `react` as a peer. The two are
tested and released together, because the handler's wire format is what `@humanikio/react` reads.

The request path: browser (`@humanikio/react`) → the customer's route (`@humanikio/sdk/server`) → Humanik
API (`@humanikio/sdk`). The key lives only in the middle and right.

## Where the contract comes from

The SDK follows the **public** API reference, never hos-api's source:

- `~/Desktop/humanik/humanikDocs/openapi/humachat.yaml` (types and operations)
- `~/Desktop/humanik/humanikDocs/content/docs/humachat/apps.mdx` (the app flow)
- `responses.mdx`, `rate-limits.mdx`, `authentication.mdx` (envelope, errors, retries)

When the API behaves differently from those pages, fix the docs or the API first (write it in
`humanikLocalDev/workspace/todos/`), then the SDK. Do not code around an undocumented behaviour
without a note in the spec saying so.

hos-api's `src/groupChats/` carries a note that these routes are used by the SDK, so changes there
are checked against the SDK's contract tests.

## Setup

```bash
npm install
npm run typecheck
npm test
```

Node 20 or later. No `.env` is needed for unit tests. Live tests read `HUMANIK_API_KEY`,
`HUMANIK_WORKSPACE_ID` and `HUMANIK_TEST_HUMA_ID` from `.env` (never committed).

## Tests

| Kind | Where | Runs | Against |
| --- | --- | --- | --- |
| Unit | `packages/*/src/**/*.test.ts` | every PR | a fake `fetch` |
| Contract | `packages/sdk/test/contract/` | every PR | recorded responses that match `humachat.yaml`, including the cases found with TradeStep StepBot (77-character message ids as cursors, stopped answers, `409` on an early stop, queued messages) |
| Live | `packages/sdk/test/live/` | by hand, and on a schedule later | a test huma in a dev workspace |

Test runner: Vitest. A bug fix comes with a test that fails before the fix.

## Code layout

`~/Desktop/humanik/humanikLocalDev/rules/codeLayout.md` applies. In short: `src/index.ts` only
re-exports; files go in role folders; a README in any folder with more than 3 files; names say
what a file does and by what means.

## Commits

Through push-notes (`~/Desktop/humanik/push-notes.yaml`), with a short lowercase note. Every
change that a customer can see also adds a changeset (`docs/releasing.md`).

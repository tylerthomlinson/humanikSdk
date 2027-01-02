# humanikSdk

TypeScript SDKs for putting a huma in a customer's app through HumaChat:
`@humanikio/sdk` (server client, plus the route handler at `@humanikio/sdk/server`) and `@humanikio/react`
(hooks). Two packages: the handler is a subpath, not its own package (decided 2026-12-11).
The parent `~/Desktop/humanik/CLAUDE.md` also applies (push-notes, closing protocol, code layout).

## Read first

- `docs/README.md`: map of the dev docs (how we develop, package and release).
- `docs/specs/v1.md`: what v1 ships, `docs/specs/namespaces.md` for the namespaces client, `docs/specs/groups.md` for
  group chats, `docs/specs/files.md` for files in chat,
  `docs/specs/embedded.md` for the ready-made components (`@humanikio/react/embedded`), and
  `docs/specs/dataHooks.md` for the data handler and the React data hooks.
  Code follows the spec; change the spec first.
- The API is defined by the **public** docs, not by hos-api's code:
  `~/Desktop/humanik/humanikDocs/openapi/humachat.yaml` and
  `~/Desktop/humanik/humanikDocs/content/docs/humachat/apps.mdx`, and for namespaces
  `~/Desktop/humanik/humanikDocs/openapi/namespaces.yaml`. Never import from hos-api.

## What we publish (decided 2026-12-11)

Every package ships to npm with all of these, like `@anthropic-ai/sdk`:

| In the package | Why |
| --- | --- |
| `dist/*.js` (ES modules) | what `import` loads |
| `dist/*.cjs` (CommonJS) | what `require()` loads, for older Node and Express apps |
| `dist/*.d.ts` and `dist/*.d.cts` | types for the customer's editor |
| `dist/*.map` | source maps back to the TypeScript |
| `src/*.ts` | the original TypeScript, so "go to definition" and stack traces show readable code |

Customers never compile our TypeScript; Node runs `dist/`. Built with `tsup`. Details:
`docs/packaging.md`.

## Rules for code here

- **The API key never reaches a browser.** `@humanikio/sdk` (client and `/server`) refuses to run in
  one, and there is no option to allow it.
- **The browser never sets the huma's instructions, tools or rules.** The huma is set up in the
  console. The browser sends text and the context the server handler allows.
- **Never retry a send** after the request may have reached the API (a send that reached it adds a
  message and starts work). Reads and cancels may retry.
- **Branch on status codes and `systemLine.code`, never on `error` text** (`responses.mdx`).
- Public types are the contract. A change to an exported name or shape is a semver decision
  (`docs/releasing.md`).
- Code layout follows `humanikLocalDev/rules/codeLayout.md`: `src/index.ts` only re-exports; role
  folders (`transport/`, `actions/`, `store/`, `concurrency/`, `routes/`, `config/`); a README per
  folder with more than 3 files; no `utils.ts`, `client.ts` or `helpers.ts` names.

## On every release

Go through `docs/releasing.md`, *Every place to update*, and Humanik's own list in hos-api
`docs/humanikDocs/sdk.md`, *Every place to update on a release* (private docs, public pages, the
apps that run on the packages). No current version numbers in prose.

## Commands

```bash
npm install
npm run typecheck
npm test
npm run build
```

## Project notes

State, decisions and next steps: `~/Desktop/humanik/humanikLocalDev/workspace/ongoingProjects/humanikSdks/`.

# humanikSdk docs

How we build, package and release the Humanik TypeScript SDKs.

| Page | What it covers |
| --- | --- |
| [developing.md](developing.md) | Repo layout, local setup, where the API contract comes from, testing |
| [packaging.md](packaging.md) | What goes into each npm package (ESM, CommonJS, types, source maps, `src/`) and why |
| [releasing.md](releasing.md) | Versions, changesets, the two GitHub workflows, publishing to npm, and every place to update on a release |
| [specs/v1.md](specs/v1.md) | What v1 ships: every public method, type, route and hook |
| [specs/namespaces.md](specs/namespaces.md) | The namespaces client (0.2.0): tables, rows, search, SQL with `params` |
| [specs/groups.md](specs/groups.md) | Group chats (sdk 0.7.0, react 0.5.0): `humachat.createGroup`, `createHumaGroupHandler`, `useHumaGroups` / `useHumaGroup` |
| [specs/files.md](specs/files.md) | Files in chat (sdk 0.10.0, react 0.8.0): `files` on a send, the handlers' `files` option, `useFileTray` |
| [specs/embedded.md](specs/embedded.md) | Embedded humas (react 0.9.0): `HumaDock`, the corner button and side panel, and `HumaChatPanel` |
| [specs/dataHooks.md](specs/dataHooks.md) | Data hooks (sdk 0.3.0, react 0.2.0): `createDataHandler` on the server, `useQuery` / `useMutation` in React |

The order of work for any change: spec → code → tests → changeset → release → [the places to update](releasing.md#every-place-to-update).

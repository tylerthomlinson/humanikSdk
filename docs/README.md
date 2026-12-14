# humanikSdk docs

How we build, package and release the Humanik TypeScript SDKs.

| Page | What it covers |
| --- | --- |
| [developing.md](developing.md) | Repo layout, local setup, where the API contract comes from, testing |
| [packaging.md](packaging.md) | What goes into each npm package (ESM, CommonJS, types, source maps, `src/`) and why |
| [releasing.md](releasing.md) | Versions, changesets, the two GitHub workflows, publishing to npm |
| [specs/v1.md](specs/v1.md) | What v1 ships: every public method, type, route and hook |

The order of work for any change: spec → code → tests → changeset → release.

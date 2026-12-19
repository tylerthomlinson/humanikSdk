---
'@humanikio/react': minor
---

Data hooks: `createDataHooks<AppData>({ api })` gives `useQuery`, `useMutation`, `client` and `invalidate`, typed from the server's own definition through `import type`. Calls the app's `createDataHandler` route by name, never with SQL. `createDataClient` gives the same calls as plain promises, and `DataRouteError` carries the stable code.

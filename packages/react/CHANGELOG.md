# @humanikio/react

## 0.2.0

### Minor Changes

- 20778d3: Data hooks: `createDataHooks<AppData>({ api })` gives `useQuery`, `useMutation`, `client` and `invalidate`, typed from the server's own definition through `import type`. Calls the app's `createDataHandler` route by name, never with SQL. `createDataClient` gives the same calls as plain promises, and `DataRouteError` carries the stable code.

## 0.1.0

### Minor Changes

- a7bcf34: First release of `@humanikio/react`: `useHumaChat` and `useHumaThreads`, talking to the
  `@humanikio/sdk/server` route handler. The handler now answers a stop that is still too early
  after its retries with `409 run_not_started` (was `502 huma_unavailable`), so the browser can try
  again.

  `toExpressRouter` now passes Express's own `req` to `auth` as its second argument, so `auth` can
  read `req.user` from sign-in middleware (`createHumaChatHandler<express.Request>` types it).

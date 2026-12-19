# @humanikio/sdk

## 0.3.0

### Minor Changes

- 20778d3: `createDataHandler` in `@humanikio/sdk/server`: the app's named queries and mutations on a namespace, run on its own server as the signed-in user, for the React data hooks. `dataKit<User>()` gives typed `query`, `mutation` and `define`; inputs are checked by any Standard Schema (zod, valibot, arktype) or a plain function; `DataError` answers an expected failure. `toNextRoute` and `toExpressRouter` now take either handler.

## 0.2.0

### Minor Changes

- d2bc8f1: Namespaces client: `humanik.namespaces` and `humanik.namespace(id)` read and write a namespace's tables, search rows, and run SQL with the `sql` template, which sends each value in `params`.

## 0.1.0

### Minor Changes

- 3745f7e: First public release: the typed HumaChat apps client (`@humanikio/sdk`) and the route handler
  (`@humanikio/sdk/server`, with the `/server/next` and `/server/express` adapters).
- a7bcf34: First release of `@humanikio/react`: `useHumaChat` and `useHumaThreads`, talking to the
  `@humanikio/sdk/server` route handler. The handler now answers a stop that is still too early
  after its retries with `409 run_not_started` (was `502 huma_unavailable`), so the browser can try
  again.

  `toExpressRouter` now passes Express's own `req` to `auth` as its second argument, so `auth` can
  read `req.user` from sign-in middleware (`createHumaChatHandler<express.Request>` types it).

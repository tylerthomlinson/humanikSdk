# @humanik/sdk

## 0.1.0

### Minor Changes

- 3745f7e: First public release: the typed HumaChat apps client (`@humanik/sdk`) and the route handler
  (`@humanik/sdk/server`, with the `/server/next` and `/server/express` adapters).
- a7bcf34: First release of `@humanik/react`: `useHumaChat` and `useHumaThreads`, talking to the
  `@humanik/sdk/server` route handler. The handler now answers a stop that is still too early
  after its retries with `409 run_not_started` (was `502 huma_unavailable`), so the browser can try
  again.

  `toExpressRouter` now passes Express's own `req` to `auth` as its second argument, so `auth` can
  read `req.user` from sign-in middleware (`createHumaChatHandler<express.Request>` types it).

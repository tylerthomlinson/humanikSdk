# @humanikio/react

## 0.1.0

### Minor Changes

- a7bcf34: First release of `@humanikio/react`: `useHumaChat` and `useHumaThreads`, talking to the
  `@humanikio/sdk/server` route handler. The handler now answers a stop that is still too early
  after its retries with `409 run_not_started` (was `502 huma_unavailable`), so the browser can try
  again.

  `toExpressRouter` now passes Express's own `req` to `auth` as its second argument, so `auth` can
  read `req.user` from sign-in middleware (`createHumaChatHandler<express.Request>` types it).

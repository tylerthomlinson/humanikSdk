---
'@humanik/react': minor
'@humanik/sdk': minor
---

First release of `@humanik/react`: `useHumaChat` and `useHumaThreads`, talking to the
`@humanik/sdk/server` route handler. The handler now answers a stop that is still too early
after its retries with `409 run_not_started` (was `502 huma_unavailable`), so the browser can try
again.

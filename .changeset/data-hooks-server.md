---
'@humanikio/sdk': minor
---

`createDataHandler` in `@humanikio/sdk/server`: the app's named queries and mutations on a namespace, run on its own server as the signed-in user, for the React data hooks. `dataKit<User>()` gives typed `query`, `mutation` and `define`; inputs are checked by any Standard Schema (zod, valibot, arktype) or a plain function; `DataError` answers an expected failure. `toNextRoute` and `toExpressRouter` now take either handler.

---
"@humanikio/sdk": minor
"@humanikio/react": minor
---

Older history: the handlers' history route takes `cursor`, and `useHumaChat` and `useHumaGroup` have `hasOlder`, `loadingOlder` and `loadOlder()`. New limit `limits.createsPerDay` (default 100) on the empty threads and groups one user may make in a day; a thread made by its first message is not counted. Over it: `429 create_cap`. Fixed: with more than 10,000 keys, `memoryLimiter()` could clear daily counts early.

---
"@humanikio/sdk": minor
"@humanikio/react": minor
---

A huma's work shows wherever it was started. The route handler's `GET /threads` now gives each thread its live `status` from one HumaChat call (it was always `idle`), and `GET /threads/:id` adds `workingOn` and `queued`, the IDs of the messages the huma is answering and has waiting. `useHumaChat` has a new `status`, `working`: the huma is busy in the open thread on something none of this user's messages wait for, such as a schedule. It shows the draft and, when the work ends, the new lines. `useHumaThreads` reads the list again every `statusInterval` ms (default 10000) while any thread is working, until all are idle.

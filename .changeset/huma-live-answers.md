---
"@humanikio/sdk": minor
"@humanikio/react": minor
---

A huma's text so far, and waits as long as a run can last.

- `threads.get()` returns `progress`: what the huma has written so far in the work running now (`{ text, updatedAt }`, or null). The route handler's `GET /threads/:id` passes it through.
- `useHumaChat` returns `draft` while a message waits: the huma's text so far, read every `draftInterval` ms (default 3000, 0 turns it off). The answer replaces it.
- `answerTimeout` (React) and `waitForAnswer`'s `timeout` now default to 2 hours, the longest a huma's run can last. The old 10-minute default gave up on answers that were still coming.
- Past `answerTimeout`, `useHumaChat` reports `answer_timeout` but keeps checking once a minute, and shows the answer if it still comes. It stops when the huma is no longer working in the thread.
- Because the hook keeps waiting past the limit, `status` stays `waiting` after `answer_timeout` (it used to go to `idle`), so a Stop button stays available. Show `answer_timeout` as "still working", not as a failure.

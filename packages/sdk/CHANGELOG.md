# @humanikio/sdk

## 0.10.0

### Minor Changes

- 93985cc: Files in chat. `messages.send` takes `files` (up to 20, 50 MB each, 100 MB together), and every message has `attachment` and `album`. On the route handlers, `files: true` lets your users send files; it is off by default, so upgrading changes nothing. In React, `send(text, { files })` on `useHumaChat` and `useHumaGroup`, and `useFileTray` for drag and drop, paste and the limits.
- 93985cc: Older history: the handlers' history route takes `cursor`, and `useHumaChat` and `useHumaGroup` have `hasOlder`, `loadingOlder` and `loadOlder()`. New limit `limits.createsPerDay` (default 100) on the empty threads and groups one user may make in a day; a thread made by its first message is not counted. Over it: `429 create_cap`. Fixed: with more than 10,000 keys, `memoryLimiter()` could clear daily counts early.

## 0.9.0

### Minor Changes

- When a huma asks another huma for help, its real answer comes minutes after the first one, as a message that answers none of yours. `useHumaChat` now shows it: the hook keeps reading an open thread for `followFor` ms after its last line (default 15 minutes, only while the tab is shown, `0` turns it off), and a send no longer skips lines posted before it. Such a message has `passedOn: { from, delivered }` in both packages, and `onAnswer` is called for it.

  A chat that was cleared while it was open gets its next answer: a long-poll after a deleted message answers `410 after_not_found`, and the hook reads the thread again.

## 0.8.0

### Minor Changes

- c2cf805: Group pictures like the console's: `GET /groups` now gives each group up to three `faces` (humi first, never your app or the signed-in user), and `@humanikio/react` exports `GroupAvatar`, `HumaAvatar` and `PersonAvatar`, which draw the same faces as the Humanik console.

## 0.7.1

### Patch Changes

- c99e95c: In a group chat with people in it (your app was put in a group a person made), a line a person writes in HumaChat itself now comes back as `role: 'user'` with `author` set to their name, and `isYou` when their user id is the viewer's. Before, it came back as a `system` line with no author.

## 0.7.0

### Minor Changes

- e233401: group chats: `humachat.createGroup` and `humachat.group(id)` with members, mentions on send and stop by huma; `thread.workingBy`; `createHumaGroupHandler` and `memoryGroups` on the server; `useHumaGroups` and `useHumaGroup` in react.

## 0.6.0

### Minor Changes

- 066695a: A huma's work shows wherever it was started. The route handler's `GET /threads` now gives each thread its live `status` from one HumaChat call (it was always `idle`), and `GET /threads/:id` adds `workingOn` and `queued`, the IDs of the messages the huma is answering and has waiting. `useHumaChat` has a new `status`, `working`: the huma is busy in the open thread on something none of this user's messages wait for, such as a schedule. It shows the draft and, when the work ends, the new lines. `useHumaThreads` reads the list again every `statusInterval` ms (default 10000) while any thread is working, until all are idle.

## 0.5.0

### Minor Changes

- e617559: `createHumaChatHandler` takes longer messages and more of them by default: `limits.maxChars` is now 100,000 characters (was 4,000), `limits.perMinute` 30 (was 6) and `limits.perDay` 1,000 (was 100). HumaChat itself has no character limit below its 1 MB request size. Set `limits` to keep the old values.

## 0.4.0

### Minor Changes

- 881e3c6: A huma's text so far, and waits as long as a run can last.

  - `threads.get()` returns `progress`: what the huma has written so far in the work running now (`{ text, updatedAt }`, or null). The route handler's `GET /threads/:id` passes it through.
  - `useHumaChat` returns `draft` while a message waits: the huma's text so far, read every `draftInterval` ms (default 3000, 0 turns it off). The answer replaces it.
  - `answerTimeout` (React) and `waitForAnswer`'s `timeout` now default to 2 hours, the longest a huma's run can last. The old 10-minute default gave up on answers that were still coming.
  - Past `answerTimeout`, `useHumaChat` reports `answer_timeout` but keeps checking once a minute, and shows the answer if it still comes. It stops when the huma is no longer working in the thread.
  - Because the hook keeps waiting past the limit, `status` stays `waiting` after `answer_timeout` (it used to go to `idle`), so a Stop button stays available. Show `answer_timeout` as "still working", not as a failure.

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

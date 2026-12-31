# @humanikio/sdk/server

Three handlers, each one route on the developer's server, Web standard in and out:

- `createHumaChatHandler()`: each signed-in end user gets their own HumaChat threads, with
  limits. Spec: `docs/specs/v1.md` section 5. Most of this page.
- `createDataHandler()`: the app's named queries and mutations on a namespace, run as the
  signed-in user, for `@humanikio/react`'s data hooks. Spec: `docs/specs/dataHooks.md`. See
  "Data handler" below.
- `createHumaGroupHandler()`: group chats, the app's users and the humi they pick in one
  conversation. Spec: `docs/specs/groups.md`. See "Group handler" below.

```
browser (no key)          this handler                      Humanik API
@humanikio/react ──HTTP──▶  auth, ownership, limits, context ─▶ @humanikio/sdk ──▶ /group-chats/...
```

Web standard in and out: `handler.handle(request: Request): Promise<Response>` works on Node 20+,
Bun, Deno and edge runtimes. Adapters: `@humanikio/sdk/server/next` (`toNextRoute`) and
`@humanikio/sdk/server/express` (`toExpressRouter`, a middleware — Express stays the developer's
dependency). An adapter passes its own request as `handle(request, native)`, and `auth` gets it
second: on Express that is `req`, so `req.user` from sign-in middleware can be read.

## The routes (the wire contract with @humanikio/react)

All under the mount path. Every answer is `{ success: true, data }` or
`{ success: false, error: <code>, message }`; branch on `error`, never on `message`.

| Route | Does |
| --- | --- |
| `GET /threads` | The user's threads, newest activity first, from the ownership store, each with its live `status` from one HumaChat thread list (`idle` for all if that call fails; no call for an empty list) |
| `POST /threads` `{ title? }` | New thread, owned by the user (201) |
| `GET /threads/:id` | Live status: `{ status, archived }` |
| `PATCH /threads/:id` `{ title }` | Rename |
| `DELETE /threads/:id` | Archive in HumaChat, drop from the user's list |
| `GET /threads/:id/messages` | History, oldest first: `{ messages, nextCursor }`. `?cursor=<nextCursor>` reads the 100 before |
| `GET /threads/:id/messages?after=<id>&wait=<s>` | One long-poll: `{ messages, timedOut }` |
| `POST /threads/:id/messages` `{ text, page? }`, or a form with the same fields (`page` as JSON text) and `files` | Send (202); with files the answer also has `messages`, one per file. Files need the `files` option (`docs/specs/files.md`). `:id = new` makes the thread, named from the first line of the text |
| `POST /threads/:id/stop` | Stop the answer: `{ stopped }` |

`ThreadView = { id, title, createdAt, lastMessageAt, status }`.
`MessageView = { id, role: 'user' | 'assistant' | 'system', content, createdAt, answers, systemLine, passedOn, stopped, attachment, album }`.
Roles: `app` → `user`, `huma`/`agent` → `assistant`, a staff member's line → `system`. The context
prefix is stripped from the user's own lines. Sender ids, app and service account fields never
reach the browser.

Error codes: `invalid_request`, `message_too_long`, `files_not_allowed`, `too_many_files` (400) · `files_too_large` (413) · `unauthorized` (401) · `not_found`
(404) · `run_in_progress`, `thread_archived`, `run_not_started` (409; a stop still too early after the retries) · `rate_limited`, `daily_cap`, `create_cap` (429, with
`retryAfter`) · `after_not_found` (410) · `huma_unavailable` (502) · `not_configured` (503) · `internal_error` (500).

Sending to an existing thread first reads it: archived → `thread_archived`, and with
`whenBusy: 'refuse'` a working or queued thread → `run_in_progress`. The check races the
platform, so a refused send is best-effort, never a lost one. A send that may have reached
HumaChat is never retried.

## Files

| File | Role |
| --- | --- |
| `humaChatHandler.ts` | Entry. `createHumaChatHandler`, route matching, the 503/401/404 gates, the error table |
| `routes/routeContext.ts` | What the route handlers share (`dm` is lazy: a thread list makes no HumaChat call) |
| `routes/threadRoutes.ts` | List, create, live status, rename, archive |
| `routes/messageRoutes.ts` | History, long-poll, send (limits, context, busy check), stop |
| `auth/endUser.ts` | The developer's `auth()`: user id or null |
| `store/ownershipStore.ts` | The `OwnershipStore` contract |
| `store/memoryOwnership.ts` | `memoryOwnership()`, for development |
| `concurrency/memoryLimiter.ts` | The `RateLimiter` contract and `memoryLimiter()` |
| `concurrency/createCap.ts` | The daily limit on empty threads and groups (`createsPerDay`) |
| `concurrency/busyCheck.ts` | The archived/busy read before a send |
| `concurrency/eachAtMost.ts` | Work on a list a few at a time, in order (the group faces in `GET /groups`) |
| `services/jsonResponses.ts` | The `{ success, data }` / `{ success: false, error }` envelope |
| `services/sendBody.ts` | A send's body: JSON, or a form with files, held to the `files` option's limits |
| `services/jsonBody.ts` | Reading and validating the request body |
| `services/contextLine.ts` | The `[humanik-context]` wrapper, applied on send, stripped on the way back |
| `services/messageView.ts` | `Message` → `MessageView`, roles and the strip |
| `adapters/next.ts` | `@humanikio/sdk/server/next`, for either handler |
| `adapters/express.ts` | `@humanikio/sdk/server/express`, for either handler |
| `humaGroupHandler.ts` | Entry. `createHumaGroupHandler`, route matching, the 503/401/404 gates, the group check |
| `routes/groupRouteContext.ts` | What the group routes share |
| `routes/groupRoutes.ts` | Groups, the humas list, members |
| `routes/groupThreadRoutes.ts` | A group's threads and messages: mentions, the from line, stop by huma |
| `store/groupStore.ts` | The `GroupStore` contract |
| `store/memoryGroups.ts` | `memoryGroups()`, for development |
| `services/authorLine.ts` | The `[humanik-from]` line: who wrote a group message |
| `services/groupMessageView.ts` | `Message` → `GroupMessageView` (`author`, `huma`); a person writing in HumaChat itself gets `author` too (0.7.1) |
| `services/routeError.ts` | The error table both chat handlers answer with |
| `dataHandler.ts` | Entry. `createDataHandler`, route matching, the gates in order, the error table |
| `routes/dataRoutes.ts` | Check the input, run the query or mutation, cut the answer down |
| `services/defineData.ts` | `dataKit<User>()`: `query`, `mutation`, `define` |
| `services/inputSchema.ts` | The input check: a Standard Schema v1 (copied interface) or a function |
| `services/dataError.ts` | `DataError`, a failure the developer answers as written |

## OwnershipStore in a real database

`memoryOwnership()` is for development: single process, lost on restart (it warns in
production). In production the store needs a database. Two shapes, about 30 lines each:

```ts
// Firestore
import type { OwnershipStore } from '@humanikio/sdk/server';

export function firestoreOwnership(db: import('firebase-admin/firestore').Firestore): OwnershipStore {
  const user = (userId: string) => db.collection('humaUsers').doc(userId).collection('humaThreads');
  return {
    async add(userId, thread) {
      await user(userId).doc(thread.id).set({ ...thread });
    },
    async owns(userId, threadId) {
      return (await user(userId).doc(threadId).get()).exists;
    },
    async list(userId) {
      const snap = await user(userId).get();
      return snap.docs.map((d) => d.data() as import('@humanikio/sdk/server').OwnershipEntry);
    },
    async rename(userId, threadId, title) {
      await user(userId).doc(threadId).update({ title });
    },
    async touch(userId, threadId, at) {
      await user(userId).doc(threadId).update({ lastSentAt: at });
    },
    async remove(userId, threadId) {
      await user(userId).doc(threadId).delete();
    },
  };
}
```

```ts
// Postgres
import type { OwnershipStore } from '@humanikio/sdk/server';

export function postgresOwnership(pool: import('pg').Pool): OwnershipStore {
  return {
    async add(userId, thread) {
      await pool.query(
        `INSERT INTO huma_threads (user_id, id, title, created_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, id) DO UPDATE SET title = EXCLUDED.title`,
        [userId, thread.id, thread.title, thread.createdAt],
      );
    },
    async owns(userId, threadId) {
      const r = await pool.query('SELECT 1 FROM huma_threads WHERE user_id = $1 AND id = $2', [userId, threadId]);
      return (r.rowCount ?? 0) > 0;
    },
    async list(userId) {
      const r = await pool.query(
        'SELECT id, title, created_at, last_sent_at FROM huma_threads WHERE user_id = $1',
        [userId],
      );
      return r.rows.map((row) => ({
        id: row.id,
        title: row.title,
        createdAt: row.created_at,
        lastSentAt: row.last_sent_at ?? undefined,
      }));
    },
    async rename(userId, threadId, title) {
      await pool.query('UPDATE huma_threads SET title = $3 WHERE user_id = $1 AND id = $2', [userId, threadId, title]);
    },
    async touch(userId, threadId, at) {
      await pool.query('UPDATE huma_threads SET last_sent_at = $3 WHERE user_id = $1 AND id = $2', [userId, threadId, at]);
    },
    async remove(userId, threadId) {
      await pool.query('DELETE FROM huma_threads WHERE user_id = $1 AND id = $2', [userId, threadId]);
    },
  };
}
```

Table: `huma_threads (user_id text, id text, title text, created_at timestamptz, last_sent_at
timestamptz, PRIMARY KEY (user_id, id))`.

## Notes

- The `context` callback is where the developer adds what the huma should know about the page,
  never who the user is by default. Its return value is sent above the message, wrapped in
  `[humanik-context]` … `[/humanik-context]` lines so the handler can strip it from the user's
  own lines on the way back.
- A client that gives up on a request (its `AbortController`) aborts the handler's own calls to
  HumaChat, and the handler answers `400 invalid_request` (the browser is usually gone by then).
- The platform's own `429` surfaces as `rate_limited` with the API's `retryAfter`; a platform
  `404` as `not_found`; anything else from HumaChat is `huma_unavailable`, with the details only
  in `onError`.

## Data handler

```
browser (no key)                  createDataHandler                         Humanik API
useQuery('myOrders', input) ──▶   auth, name, limit, input check, run  ──▶   ns.sql → /sql/run
```

The browser sends a name and an input, never SQL. Routes: `POST /query/:name` answers
`{ rows, rowCount, truncated }` only (never `executedSQL`); `POST /mutation/:name` answers the
`run`'s own value, with an `SqlResult` cut to `{ rows, rowCount, rowsAffected }`. Checks in this
order: `not_configured` (503) → `unauthorized` (401) → `not_found` (404; own keys only, so
`toString` is never a query) → `invalid_request` (400) → `rate_limited` (429, per user, default
120 a minute) → `invalid_input` (400, with `issues`) → `run`. A `DataError` goes through as
written; Humanik's 429 as `rate_limited`; anything else is `query_failed` / `mutation_failed`
(500), with Humanik's own text only in `onError`, because it names tables and columns.

## Group handler

```
browser (no key)                 createHumaGroupHandler                          Humanik API
useHumaGroup ──HTTP──▶  auth, group store, humas list, from line, limits ──▶  /group-chats/:id/...
```

HumaChat sees one member for all the app's users, the app, so the `GroupStore` keeps which user
is in which group (a `GroupStore` in a database is the same shape as the `OwnershipStore`
examples above, keyed by group). Each send starts with `[humanik-from user="…"]Name[/humanik-from]`
so the humi know who is talking; it comes back as `author`. Mentions, adds and removes only ever
name humi from `humas` (`huma_not_allowed` otherwise). Routes: `docs/specs/groups.md`.

# @humanikio/react

React hooks for a chat with a huma in your own app, and for reading and writing a namespace
from your own app ([Data hooks](#data-hooks)). They talk only to your server's route handlers
(`createHumaChatHandler` and `createDataHandler` from `@humanikio/sdk/server`); the Humanik API
key stays on your server and never reaches the browser.

```
browser (no key)              your server                         Humanik API
@humanikio/react  ──HTTP──▶     @humanikio/sdk/server  ──▶ @humanikio/sdk  ──▶  HumaChat
useHumaChat, useHumaThreads   auth, ownership, limits, context
```

Hooks to draw a chat your own way, the console's faces (`GroupAvatar`, `HumaAvatar`, `PersonAvatar`),
and ready-made chat components in [`@humanikio/react/embedded`](#embedded-humas).

```bash
npm install @humanikio/react
```

React 18 or 19 (a peer dependency). No other dependency.

## Embedded humas

A button in the corner of every page that opens a side panel, where people chat with the humas your
app defines (since 0.9.0). Mount one route handler for each huma, then put this once in the layout of
your signed-in pages:

```tsx
'use client';
import { HumaDock } from '@humanikio/react/embedded';

const HUMAS = [
  { id: 'sales', name: 'Sales', api: '/api/huma/sales', description: 'Knows every lead' },
  { id: 'help', name: 'Help', api: '/api/huma/help', starters: ['What can you do?'] },
];

export function AppHumas() {
  return <HumaDock humas={HUMAS} headers={authHeaders} files />;
}
```

Each route fixes its huma's id on your server, so a person can reach only the humas you list. Nothing
to style or import: `theme="light"` and the `--hk-…` variables change the look. `HumaChatPanel` puts
one huma's chat in a box of your page instead. Every prop: `docs/specs/embedded.md`.

## A chat panel

```tsx
'use client';
import { useState } from 'react';
import { useHumaChat } from '@humanikio/react';

export function HelpChat() {
  const { messages, send, stop, status, error } = useHumaChat({ api: '/api/huma' });
  const [text, setText] = useState('');

  return (
    <div>
      {messages.map((m) => (
        <p key={m.id} className={m.role}>
          {m.systemLine ? 'The huma could not answer that one.' : m.content}
          {m.stopped && ' (stopped)'}
        </p>
      ))}
      {status === 'waiting' && <p>Thinking…</p>}
      {error && <p role="alert">{error.code === 'rate_limited' ? `Wait ${error.retryAfter}s` : error.message}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void send(text); setText(''); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} />
        {status === 'idle' ? <button>Send</button> : <button type="button" onClick={() => void stop()}>Stop</button>}
      </form>
    </div>
  );
}
```

`api` is where the handler is mounted: a path on the same site (`/api/huma`), or a full URL on
another one (then send a token in `headers`, see below).

## `useHumaChat(options)`

| Option | | |
| --- | --- | --- |
| `api` | required | The handler's mount path or URL |
| `threadId` | optional | A thread to open. Omit or `null` to start a new thread on the first send |
| `headers` | optional | An object, or a function (may be async) called before every request, for example `async () => ({ Authorization: \`Bearer ${await user.getIdToken()}\` })` |
| `page` | optional | `{ path }` sent with every message, for the handler's `context()` |
| `wait` | optional | Seconds each long-poll asks the server to hold. Default 25; the handler caps it at its `maxWait` |
| `answerTimeout` | optional | Milliseconds to wait for an answer before `error.code === 'answer_timeout'`. Default 2 hours. The hook keeps checking once a minute after that and shows the answer if it comes |
| `draftInterval` | optional | Milliseconds between reads of the huma's text so far (`draft`) while a message waits. Default 3000; 0 turns it off |
| `onAnswer` | optional | `(message) => void`, once for each line that ends a wait |
| `onError` | optional | `(error) => void`, for every failure |
| `fetch` | optional | A custom fetch (tests, or `credentials: 'include'`) |

Returns:

| Field | |
| --- | --- |
| `messages` | `HumaChatMessage[]`, oldest first. The handler's `MessageView` plus `pending` |
| `send(text, { page?, files? })` | Resolves to `{ threadId, messageId }`, or `null` when refused (see `error`). Never rejects |
| `stop()` | Stops the huma's answer. Resolves to `{ stopped }` (`false` when nothing was running), or `null` when it failed (see `error`). Never rejects |
| `status` | `'loading' \| 'idle' \| 'sending' \| 'waiting' \| 'working' \| 'stopping'`. `working`: the huma is busy in this thread on something none of this user's messages wait for |
| `error` | `HumaRouteError \| null`: the last failure, cleared on the next send |
| `threadId` | The thread on screen; set after the first send when started with none |
| `draft` | `{ text, updatedAt }` while a message waits and the huma has written something, else `null`. Show it as a draft answer; the answer replaces it and holds its text |

### Files

Turn on `files` on the route handler (sdk 0.10.0), then:

```tsx
const tray = useFileTray();
<div {...tray.dropProps}>
  {tray.isDragging && <p>Drop to attach</p>}
  <textarea onPaste={tray.onPaste} />
  <input type="file" multiple onChange={(e) => tray.add(e.target.files ?? [])} />
</div>
// Keep the files until the send has worked: the tray is the only copy.
if (await chat.send(text, { files: tray.files })) tray.clear();
```

Show `tray.leftOut`, the files that did not fit. Each file comes back as its own message with
`attachment: { url, fileName, mimeType, sizeBytes, kind }`; files sent together share `album.id`,
and the text is on the first.

### Older messages

A chat opens on its newest 100 messages. While `hasOlder` is true, `loadOlder()` puts the 100
before them at the top (`loadingOlder` while it reads). Keep the scroll position yourself.

What it does for you:

- **Your message shows at once.** `send` adds it with a temporary `local_…` id and
  `pending: true`, then swaps in the stored id in the same place. A refused send takes it back
  out (put the text back in the input from `error`).
- **It waits for the answer.** It long-polls `GET /threads/:id/messages?after=<id>&wait=<s>`,
  asking again on `timedOut` and after a dropped connection or a 5xx (1 s, doubling to 15 s). A
  `429` waits its `retryAfter`. A `400`, `401`, `403` or `404` ends the wait with `error`.
- **Answers are matched by `answers`, never by position.** A line that answers something else
  does not end the wait. One line can answer several queued messages (`answersMessageIds`).
- **An answer from another huma arrives later.** When the huma asks another huma, its first answer
  says so and ends the wait. The real one comes minutes later with `passedOn: { from, delivered }`.
  The hook shows it and calls `onAnswer`: it keeps reading an open thread for `followFor` ms after
  its last line (default 15 minutes, only while the tab is shown, `0` turns it off).
- **Platform lines end the wait.** A `systemLine` (`run_not_started`, `run_failed`) is kept in
  `messages` as is; branch on `systemLine.code` (`huma_busy`, `timeout`, …), never on `content`.
  It never resends.
- **A send to a new thread makes the thread** (`POST /threads/new/messages`) and switches to it:
  `threadId` changes from `null` to the new id. If you pass `threadId` yourself, pass this new
  one back (as in the thread list below); the hook sees it is the thread already on screen and
  does not reload it.
- **Stop.** `stop()` calls `POST /threads/:id/stop`. Right after a send the huma may not have
  started; the handler retries that for about 5 s, and when it still answers
  `409 run_not_started` the hook tries again every second, five more times. `status` stays
  `stopping` until the cut-short answer arrives with `stopped: true`.
- **Reloaded mid-answer.** When a thread opens while the huma is still working in it, the hook
  waits for the answer again.
- **Clean up.** Every request is aborted on unmount and when `threadId` changes. Safe under
  React StrictMode.

## `useHumaThreads(options)`

```tsx
const { threads, create, rename, archive, refresh, status, error } =
  useHumaThreads({ api: '/api/huma', headers, enabled: panelOpen });
```

`threads` is the user's own list, newest activity first (`ThreadView`). Every `status` in it is
`idle`: the list comes from your ownership store, not HumaChat. `create({ title? })`,
`rename(id, title)` and `archive(id)` update the list and resolve to the thread (or `true`), or
`null` / `false` with `error` set. `enabled: false` makes no request until it turns true.

A thread list and a chat together:

```tsx
const [threadId, setThreadId] = useState<string | null>(null);
const list = useHumaThreads({ api: '/api/huma' });
const chat = useHumaChat({ api: '/api/huma', threadId });

async function onSend(text: string) {
  const sent = await chat.send(text);
  if (sent && sent.threadId !== threadId) {
    setThreadId(sent.threadId);  // follow the new thread
    void list.refresh();         // and show it in the list
  }
}
```

## Group chats

`useHumaGroups` and `useHumaGroup` (since 0.5.0) read `createHumaGroupHandler`'s routes: a
group with your users and the humi they pick, like a group in HumaChat's console.

```tsx
const { groups, humas, create } = useHumaGroups({ api: '/api/groups' });
const g = useHumaGroup({ api: '/api/groups', groupId });

g.messages;                               // everyone's lines, live; each has author or huma
g.working;                                // the humi working in the open thread
await g.send('@Sales price this roof');   // @Name and @all are read from the text
await g.stop(salesId);                    // or g.stop() for every working huma
```

`select(threadId)` opens a thread (`null` starts one on the next send); `addHuma`, `removeHuma`,
`rename`, `remove`, `renameThread` and `archiveThread` change the group. A huma not in the
handler's `humas` list answers `huma_not_allowed`.

## Errors

`error` is a `HumaRouteError` (an `Error`) with `code`, `status` and `retryAfter`. Branch on
`code`:

| `code` | Status | When |
| --- | --- | --- |
| `invalid_request` | 400 | Empty text, bad body or cursor |
| `message_too_long` | 400 | Over the handler's `maxChars` |
| `unauthorized` | 401 | Your `auth()` returned null: sign in again |
| `not_found` | 404 | Not this user's thread (or group) |
| `huma_not_allowed` | 400 | A group call named a huma the handler does not offer |
| `huma_refused` | 400, 403 | HumaChat refused a huma on a group create or add (already in it, archived, or the key may not use it) |
| `run_in_progress` | 409 | The huma is still answering in this thread (handler `whenBusy: 'refuse'`) |
| `thread_archived` | 409 | The thread is archived: start a new one |
| `run_not_started` | 409 | A stop came too early, after every retry |
| `rate_limited`, `daily_cap` | 429 | Too many messages; `retryAfter` is in seconds |
| `after_not_found` | 410 | The chat was cleared while it was open. The hook reads the thread again by itself, so it never shows as `error` |
| `huma_unavailable` | 502 | HumaChat failed |
| `not_configured` | 503 | The handler has no key or huma id |
| `internal_error` | 500 | Your `auth()`, `context()` or store threw |
| `network_error` | 0 | No answer reached the browser |
| `invalid_response` | any | The answer was not the handler's JSON: check `api` |
| `answer_timeout` | 0 | No answer within `answerTimeout` |

## Data hooks

Your server names the queries and mutations, and runs them as the signed-in user; the browser
calls them by name with an input, never with SQL.

```ts
// app/api/data/[...path]/route.ts (server)
import { createDataHandler, dataKit, DataError } from '@humanikio/sdk/server';
import { toNextRoute } from '@humanikio/sdk/server/next';
import { z } from 'zod';

const { query, mutation, define } = dataKit<{ id: string; email: string }>();

const data = define({
  queries: {
    myOrders: query({
      input: z.object({ status: z.enum(['open', 'shipped']) }),
      run: ({ ns, user, input }) =>
        ns.sql<{ id: string; total: number }>`select id, total from orders
          where customer_email = ${user.email} and status = ${input.status}`,
    }),
  },
  mutations: {
    cancelOrder: mutation({
      input: z.object({ id: z.string() }),
      run: async ({ ns, user, input }) => {
        const r = await ns.sql`update orders set status = 'cancelled'
          where id = ${input.id} and customer_email = ${user.email}`;
        if (r.rowsAffected === 0) throw new DataError('not_found', 'No such order.', 404);
        return { cancelled: input.id };
      },
    }),
  },
});
export type AppData = typeof data;

const handler = createDataHandler({
  data,
  namespaceId: process.env.ORDERS_NAMESPACE_ID!,
  auth: async (req) => (await getSession(req))?.user ?? null,
});
export const { POST } = toNextRoute(handler);
```

```tsx
// lib/data.ts (browser)
import { createDataHooks } from '@humanikio/react';
import type { AppData } from '@/app/api/data/[...path]/route';   // types only: no server code in the bundle
export const { useQuery, useMutation, client, invalidate } = createDataHooks<AppData>({ api: '/api/data' });

// a component
const orders = useQuery('myOrders', { status: 'open' });
const cancel = useMutation('cancelOrder', { invalidates: ['myOrders'] });
orders.rows.map((o) => <Row key={o.id} order={o} onCancel={() => cancel.mutate({ id: o.id })} />);
```

`useQuery(name, input?, { enabled, refetchInterval })` returns `{ data, rows, status, isFetching,
error, refetch }`. `status` is `loading` until the first answer, then `success` or `error`
(`idle` while `enabled` is false). The last answer stays while a fresh one loads. Components
asking the same name and input share one request.

`useMutation(name, { invalidates, onSuccess })` returns `{ mutate, status, data, error, reset }`.
`mutate(input)` resolves to the answer, or `null` with `error` set; it never rejects and is never
retried. After a success, the queries named in `invalidates` load again.

`client.query(name, input)` and `client.mutate(name, input)` are the same calls as plain promises
that reject with a `DataRouteError`, for TanStack Query or code outside React.
`createDataClient<AppData>({ api })` makes one without the hooks.

Errors are a `DataRouteError` with `code`, `status`, `retryAfter` and, on `invalid_input`,
`issues: [{ path, message }]`. Codes: `unauthorized` (401), `not_found` (404), `invalid_request`
and `invalid_input` (400), `rate_limited` (429), `query_failed` and `mutation_failed` (500),
`not_configured` (503), your own `DataError` codes, and `network_error` / `invalid_response`.

## Files

`src/` is laid out by role (`humanikLocalDev/rules/codeLayout.md`); `src/README.md` maps it.

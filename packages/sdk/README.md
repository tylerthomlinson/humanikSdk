# @humanikio/sdk

Put a huma in your app. Your server talks to the huma through HumaChat with a service account key.
Server only: it refuses to run in a browser, so the key is never exposed.

```bash
npm install @humanikio/sdk
```

```ts
import Humanik from '@humanikio/sdk';

const humanik = new Humanik(); // HUMANIK_API_KEY, HUMANIK_WORKSPACE_ID, optional HUMANIK_BASE_URL

const dm = await humanik.humachat.openDirectMessage(humaId);
const thread = await dm.threads.create({ name: `Customer ${customerId}` });
const sent = await dm.messages.send({ threadId: thread.id, content: 'Where is order 88120?' });
const answer = await sent.waitForAnswer();

if (answer.outcome === 'answered') console.log(answer.message.content);
```

`answer.outcome` is `answered`, `stopped`, `failed` (with `code`) or `not_started` (with `code`,
for example `huma_busy`). Branch on those, never on text.

## Behaviour you should know

- **Message lists come back oldest first.** The raw API is newest first; the SDK reverses it.
  If you port code that reversed the API's pages, drop the reversal.
- **`threads.stop()` waits for a run that has not started yet.** By default it retries the
  "not started" 409 for up to 5 s. Pass `retryNotStarted: false` to fail fast with
  `RunNotStartedYetError` (a UI stop button usually wants that). Stopping a thread with
  nothing running resolves to `StopResult { stopped: false }` instead of throwing.
- **`message.systemLine` is set only for `run_not_started` and `run_failed` lines.** Every
  other message has `systemLine: null`, so a line with a role other than `system` never carries
  one.
- **An abort you cause surfaces as `APIUserAbortError`**, not a native `AbortError`.

The key needs `groupchat:send` and `groupchat:read` on the workspace and `huma:use` on the huma.
SDK guide: https://docs.humanik.io/docs/sdks (the client, the route handler, every error).
The HTTP flow underneath: https://docs.humanik.io/docs/humachat/apps

## Namespaces: tables, rows and SQL

```ts
const ns = humanik.namespace(namespaceId);
const { rows, truncated } = await ns.sql<Order>`select id, total from orders where customer_id = ${customerId}`;
await ns.table('orders').rows.insert({ customer_id: customerId, total: 42 });
const page = await ns.table('orders').rows.list({ limit: 20, filters: { status: 'open' } });
```

Each `${value}` in `ns.sql` is sent as `$1`, `$2` … with the value in `params`, never pasted
into the SQL text. The key needs `datasource:read` on the namespace, and `datasource:manage` to
write. A write is retried only on a 429. Guide: https://docs.humanik.io/docs/sdks/namespaces

## The route handler

`@humanikio/sdk/server` is `createHumaChatHandler()`: one route on your server that gives each
signed-in user their own HumaChat threads, with limits. It takes your API key, calls
`auth(request)` for the end user's id (on Express, `auth(request, req)` also gets Express's own `req`), and keeps who-owns-which-thread in an `OwnershipStore`
(`memoryOwnership()` for development, a database in production):

```ts
// app/api/huma/[...path]/route.ts
import { createHumaChatHandler, memoryOwnership } from '@humanikio/sdk/server';
import { toNextRoute } from '@humanikio/sdk/server/next';

const handler = createHumaChatHandler({
  humaId: process.env.HUMANIK_HUMA_ID!,
  auth: async (req) => (await getSession(req))?.userId ?? null,
  ownership: memoryOwnership(), // swap for a database adapter in production
});
export const { GET, POST, PATCH, DELETE } = toNextRoute(handler);
```

The browser then talks only to `/api/huma` — no key, and every user is walled off in their own
threads. `@humanikio/react` is the hooks package that reads these routes. The route
table, the answer shapes and every error code are in `src/server/README.md` in the repo.

Spec: `docs/specs/v1.md` in the repo.

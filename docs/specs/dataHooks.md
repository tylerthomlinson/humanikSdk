# Spec: data hooks (`@humanikio/sdk` 0.3.0, `@humanikio/react` 0.2.0)

Decided 2026-12-19 in the review doc "Data hooks: useQuery from React through your backend"
(https://claude.ai/artifact/GjHs9Cyq6i3dpFD6xFKynf). Project notes:
`humanikLocalDev/workspace/ongoingProjects/dataHooks/`. Builds on `namespaces.md` (0.2.0).

## 1. What it is

A React app reads and writes a namespace through its own backend. The browser calls a query or
a mutation **by name** with an input; the backend checks the input, runs the developer's code
with the key as the signed-in user, and sends back only the rows.

```
browser (no key)                 the app's backend                       Humanik
useQuery('myOrders', input) ──▶  createDataHandler: auth, input, run ──▶ ns.sql → /sql/run
```

Same shape as HumaChat (`v1.md` sections 5 and 6): a Web-standard handler with Next.js and
Express adapters, hooks with no dependency beyond React, and a `{ success, data }` envelope.

## 2. Not in it

- SQL from the browser, in any form (A1).
- Live updates; `refetchInterval` polls (A5).
- Saved queries in Humanik and a `query:run` action (B1, a later project).
- A cache shared across tabs, or persisted.

## 3. Server: `@humanikio/sdk/server`

```ts
import { dataKit, createDataHandler, DataError } from '@humanikio/sdk/server';

type User = { id: string; email: string };
const { query, mutation, define } = dataKit<User>();

export const data = define({
  queries: {
    myOrders: query({
      input: z.object({ status: z.enum(['open', 'shipped']) }),   // any Standard Schema, or (raw) => value
      run: ({ ns, user, input }) => ns.sql<Order>`select … where customer_email = ${user.email} and status = ${input.status}`,
    }),
  },
  mutations: {
    cancelOrder: mutation({
      input: z.object({ id: z.string() }),
      run: async ({ ns, user, input }) => {
        const r = await ns.sql`update orders set status = 'cancelled' where id = ${input.id} and customer_email = ${user.email}`;
        if (r.rowsAffected === 0) throw new DataError('not_found', 'No such order.', 404);
        return { cancelled: input.id };
      },
    }),
  },
});
export type AppData = typeof data;

const handler = createDataHandler({ data, namespaceId, auth: async (req) => (await session(req))?.user ?? null });
```

### 3.1 `dataKit<User>()`

Returns `{ query, mutation, define }` typed for `User`, the value `auth` returns.

- `query({ input?, run })`: `run(ctx)` returns a promise of something with `rows` (an
  `SqlResult` from `ns.sql` / `ns.run`, or a `RowPage` from `rows.list`).
- `mutation({ input?, run })`: `run(ctx)` returns any JSON value. An `SqlResult` is cut down
  as in 3.4.
- `ctx = { ns, client, user, input, request }`. `ns` is the handler's namespace; `client` the
  `Humanik` client, for another namespace.
- `input`: a Standard Schema v1 (zod 3.24+, valibot 1, arktype 2) or a function
  `(raw: unknown) => In` that throws to refuse. Without it, the input is `undefined` and a body
  that carries one is refused.
- `define({ queries?, mutations? })` returns its argument, typed. Names are the object keys,
  `/^[A-Za-z][A-Za-z0-9_]{0,63}$/`.

### 3.2 `createDataHandler(opts)`

| Option | Default | Does |
| --- | --- | --- |
| `data` | required | from `define` |
| `namespaceId` | required | the namespace `ns` points at |
| `auth(request, native)` | required | the signed-in user, or `null` for 401 |
| `client` / `apiKey`, `workspaceId`, `baseURL` | env | as `createHumaChatHandler` |
| `limits.perMinute` | 120 | per user, queries and mutations together |
| `limiter` | `memoryLimiter()` | |
| `limitKey(user)` | `user.id`, or the string itself | what a limit counts by |
| `onError(err, request)` | none | logging; never changes the response |

`handler.handle(request, native)`. The adapters `toNextRoute` and `toExpressRouter` take any
handler with that method.

### 3.3 Routes (the wire contract with `@humanikio/react`)

| Route | Body | Answer |
| --- | --- | --- |
| `POST /query/:name` | `{ input? }` | `200 { success: true, data: { rows, rowCount, truncated } }` |
| `POST /mutation/:name` | `{ input? }` | `200 { success: true, data: <run's value, cut down per 3.4> }` |

Matched as a suffix, like the chat routes. Order of checks: configured (503 `not_configured`)
→ `auth` (401) → route and name (404) → body (400 `invalid_request`) → limit (429) → input (400
`invalid_input`) → `run`.

| Code | Status | When |
| --- | --- | --- |
| `not_configured` | 503 | no key or workspace, or no `namespaceId` |
| `unauthorized` | 401 | `auth` returned null |
| `not_found` | 404 | no such route, query or mutation |
| `invalid_request` | 400 | the body is not JSON, or the request was aborted |
| `invalid_input` | 400 | the input check refused; `issues: [{ path, message }]` |
| `rate_limited` | 429 | the per-user limit, or Humanik's own 429; `retryAfter` |
| a `DataError`'s code | its status (400-499) | the developer's `run` threw one |
| `query_failed` / `mutation_failed` | 500 | anything else thrown, including every Humanik error; the detail goes to `onError` only |

### 3.4 What reaches the browser

A query answers `{ rows, rowCount: r.rowCount ?? r.count ?? rows.length, truncated: r.truncated
?? false }`. A mutation value that has `executedSQL` is cut to `{ rows, rowCount, rowsAffected }`.
`executedSQL`, `tables` and every Humanik error text stay on the server.

## 4. Browser: `@humanikio/react`

```tsx
import type { AppData } from '@/app/api/data/[...path]/route';
export const { useQuery, useMutation, client, invalidate } = createDataHooks<AppData>({ api: '/api/data' });

const orders = useQuery('myOrders', { status: 'open' });         // { data, rows, status, isFetching, error, refetch }
const cancel = useMutation('cancelOrder', { invalidates: ['myOrders'] }); // { mutate, status, data, error, reset }
```

- Types come from `typeof data` through `import type`, so no server code reaches the bundle.
  The react package reads the shape structurally and never imports `@humanikio/sdk`.
- `useQuery(name, input?, { enabled = true, refetchInterval })`:
  `status` is `loading` (no answer yet), `success` or `error`; `rows` is `data?.rows ?? []`;
  `isFetching` is true while a request is out. A cached answer shows at once while a fresh one
  loads. One request at a time per name and input (key = name + stable JSON of the input).
- `useMutation(name, { invalidates, onSuccess })`: `mutate(input)` resolves to the data, or
  `null` on failure with `error` set; it never rejects. After success, every cached query whose
  name is in `invalidates` loads again (or is dropped if nothing shows it).
- `client.query(name, input?, { signal })` and `client.mutate(...)`: plain promises that reject
  with `DataRouteError`, for TanStack Query, other frameworks and scripts.
- `invalidate(name?)`: reload one query name, or all.
- `DataRouteError { code, message, status, retryAfter, issues }`; `network_error` (status 0)
  when the route cannot be reached, `invalid_response` when it is not the handler.
- No retries in the hooks; `refetch` is the user's.

## 5. Tests

- `server/dataHandler.test.ts` against `FakeHumanikApi`: each route, each error code and its
  order, the cut-down answers, `DataError`, Standard Schema and function inputs, limits.
- `react/src/useQuery.test.tsx`, `useMutation.test.tsx` against the real `createDataHandler`
  served as `fetch`, with `FakeHumanikApi` behind it.
- `examples/data-hooks-next/` run locally against a test namespace (C2).

## 6. Release

`release.yml` runs `changeset version` (the `version: true` input ran the shell command `true`)
and opens the version PR with `CHANGESETS_TOKEN`. Changesets: sdk minor (0.3.0), react minor
(0.2.0).

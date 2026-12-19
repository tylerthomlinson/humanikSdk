# Spec: the namespaces client (`@humanikio/sdk` 0.2.0)

Decided 2026-12-18 in the review doc "Data SDK: namespace tables and SQL from apps"
(https://claude.ai/artifact/HjVHTR5aq1RnHsLZHiJVEV). Project notes:
`humanikLocalDev/workspace/ongoingProjects/namespacesSdk/`.

## 1. What it is

A server-side client for a workspace's namespaces: list them, read a table's columns, read and
write rows, search rows by meaning, and run SQL with values sent as `params`. It wraps public
routes only, from `humanikDocs/openapi/namespaces.yaml`; `params` on `runSql` is new in the API on
the same day.

```ts
const ns = humanik.namespace('ns_123');
const { rows } = await ns.sql<Order>`select id, total from orders where customer_id = ${id}`;
await ns.table('orders').rows.insert({ customer_id: id, total: 42 });
```

## 2. Not in it

- Creating, renaming or deleting namespaces and tables (done once in the app; A1).
- Sources, transforms, files, duplicates, prompt subscriptions.
- Saved queries, a `query:run` action, a browser route and `useQuery` (next project; C4).
- Per-end-user row security. The key sees the whole namespace; the app's server filters.

## 3. Surface

| Call | Route | Retry |
| --- | --- | --- |
| `humanik.namespaces.list()` | `GET /namespaces?workspaceId=` | safe |
| `humanik.namespaces.get(id)` | `GET /namespaces/{id}` | safe |
| `humanik.namespace(id)` | none: returns a handle | |
| `ns.get()` | `GET /namespaces/{id}` | safe |
| `` ns.sql`…${v}…` `` | `POST /namespaces/{id}/sql/run` `{ sql: '…$1…', params: [v] }` | safe for a `SELECT`, else 429 only |
| `ns.run(sql, params?, { dryRun? })` | same | same |
| `ns.tables.list()` | `GET /namespaces/{id}/tables` | safe |
| `ns.table(t).schema()` | `GET …/tables/{t}/schema` | safe |
| `ns.table(t).search(query, { matchLimit?, similarityThreshold? })` | `POST /namespaces/{id}/records/search` | safe |
| `ns.table(t).rows.list({ limit, offset, orderBy, ascending, select, filters })` | `GET …/tables/{t}/rows` | safe |
| `ns.table(t).rows.insert(data)` | `POST …/rows` | 429 only |
| `ns.table(t).rows.insertMany(rows)` | `POST …/rows/bulk` | 429 only |
| `ns.table(t).rows.update(rowId, data)` | `PATCH …/rows/{rowId}` | 429 only |
| `ns.table(t).rows.updateWhere(filters, data)` | `PATCH …/rows` | 429 only |
| `ns.table(t).rows.delete(rowId)` | `DELETE …/rows/{rowId}` | 429 only |
| `ns.table(t).rows.deleteWhere(filters)` | `DELETE …/rows` | 429 only |

Every write is retried only on a 429, the same rule as a HumaChat send: a write that may have
reached the API is never repeated.

## 4. Values (`sqlTemplate.ts`)

- The template's parts are joined with `$1`, `$2` …; the values go in `params`. A value never
  enters the SQL text in the SDK.
- `SqlValue` = text, a finite number, `true`, `false`, `null`, a `Date`, an array or a plain
  object. A `Date` becomes its ISO 8601 text (A4). `undefined`, a `bigint`, `NaN`, `Infinity`,
  an invalid `Date`, a function, text with a NUL character, or more than 100 values throw
  `HumanikError` before any request.
- `rows<T>` is a type hint; nothing is checked at run time (A5).

## 5. Results

- `SqlResult<T>`: `rows`, `rowCount`, `truncated`, `rowsAffected?`, `operationType`, `tables`,
  `dryRun`, `executedSQL`. `executedSQL` holds the values: do not log it if they are private.
- `RowPage<T>`: `rows`, `count` (all rows matching `filters`).
- `Namespace` leaves out `tenantId` and `supabaseUid`, which no call takes.
- Errors are the existing classes: a refused statement is a `BadRequestError` with the server's
  `error`; no `datasource:read` / `datasource:manage` is a `PermissionDeniedError`.

## 6. Tests

`src/namespaces/namespaces.test.ts`, against `FakeHumanikApi`: the wire shape of every call, the
template's `$n` numbering, each refused value, the retry rule for reads and writes, and the
normalisers.

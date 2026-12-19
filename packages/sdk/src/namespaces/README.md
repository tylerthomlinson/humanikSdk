# namespaces/

A workspace's namespaces (`humanik.namespaces`, `humanik.namespace(id)`): tables, rows, search
and SQL with values in `params`. Spec: `docs/specs/namespaces.md`. API:
`humanikDocs/openapi/namespaces.yaml` and `humanikDocs/content/docs/namespaces/sql.mdx`.

| File | Role |
| --- | --- |
| `namespacesResource.ts` | Entry. `list()`, `get(id)`, `handle(id)` |
| `namespaceHandle.ts` | One namespace: `get`, `sql` (tagged template), `run`, `tables.list`, `table(name)` |
| `tableHandle.ts` | One table: `schema`, `search`, and `rows` (list, insert, insertMany, update, updateWhere, delete, deleteWhere) |
| `namespacesApiShapes.ts` | The API's own shapes, the public types, and the paths |
| `services/sqlParams.ts` | Template → `$n` text + `params`; checks each value; which statements are safe to retry |
| `services/normaliseNamespaceData.ts` | API shapes → public types |

Flow of a query: `` ns.sql`…${v}` `` → `sqlFromTemplate` (`$1` in the text, `v` in `params`) →
`POST /namespaces/{id}/sql/run` (retried only for a plain `SELECT` or a dry run) →
`normaliseSqlResult`.

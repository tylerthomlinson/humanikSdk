# @humanikio/react source

Specs: `docs/specs/v1.md` section 6 (chat) and `docs/specs/dataHooks.md` section 4 (data hooks).
The routes they call: `packages/sdk/src/server/`.

| File | Role |
| --- | --- |
| `index.ts` | Entry: re-exports only |
| `types.ts` | Public types, `HumaRouteError`, and the wire shapes (twin of the handler's `ThreadView` and `MessageView`) |
| `services/olderPages.ts` | `hasOlder`, `loadOlder()`: older history for both chat hooks |
| `useFileTray.ts` | Entry hook: the files waiting to be sent (drop, paste, pick) and their limits |
| `useHumaChat.ts` | Entry hook: one thread's messages, send, stop, status |
| `useHumaThreads.ts` | Entry hook: the user's thread list |
| `useHumaGroups.ts` | Entry hook: the user's groups and the humi they may add (spec `docs/specs/groups.md`) |
| `useHumaGroup.ts` | Entry hook: one group: members, shared threads, live messages from everyone, send with mentions, stop by huma |
| `groupTypes.ts` | Group types and wire shapes (twin of the group handler's views) |
| `embedded/` | The second entry, `@humanikio/react/embedded`: `HumaDock` and `HumaChatPanel` (its own README) |
| `faces/` | `GroupAvatar`, `HumaAvatar`, `PersonAvatar`: the console's faces, copied from hos-frontend (its own README) |
| `transport/groupRouteHttp.ts` | UP: one function per group handler route |
| `services/mentionsIn.ts` | `@all` / `@Name` in a message's text → mentions |
| `services/tabVisibility.ts` | Tab hidden or shown, and the one error conversion |
| `transport/humaRouteHttp.ts` | UP: one function per handler route; `routeCaller`, the envelope and `HumaRouteError`, shared with the group routes |
| `services/messageList.ts` | The list keyed by id, the pending message, `settleWaiting` (match by `answers`) |
| `services/longPollLoop.ts` | The wait: poll with `after`, backoff, stop on 400/401/403/404; reads the thread again on a 410 (the chat was cleared) |
| `actions/stopAnswer.ts` | Stop, retrying `409 run_not_started` |
| `createDataHooks.ts` | Entry: `createDataHooks<AppData>` and `createDataClient`, bound to one route and one cache |
| `dataTypes.ts` | Data hook types, read from the app's `typeof data`, and `DataRouteError` |
| `useQuery.ts` | `useQuery`: one named query's rows, through the cache |
| `useMutation.ts` | `useMutation`: one named mutation, then `invalidates` |
| `transport/dataRouteHttp.ts` | UP: `POST /query/:name` and `/mutation/:name`, the envelope, `DataRouteError` |
| `services/queryCache.ts` | Answers keyed by name + stable JSON input; one request at a time; invalidate |
| `testing/` | Not published: a stateful fake HumaChat, and the real chat and data handlers served as `fetch` |

The flow of a send (`useHumaChat.ts`): `pendingMessages` (one line per file, `services/localFiles.ts`) → `humaRouteHttp.send` →
`confirmPending` → `longPollLoop` → `mergeMessages` + `settleWaiting` on each batch → `onAnswer`.

Tests (`*.test.tsx`, jsdom) run the hooks against the real `createHumaChatHandler` with
`testing/fakeHumaChatPlatform.ts` behind it, so they check the real wire contract.

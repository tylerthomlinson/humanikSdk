# @humanikio/react source

Spec: `docs/specs/v1.md` section 6. The routes it calls: spec 5.2 (`packages/sdk/src/server/`).

| File | Role |
| --- | --- |
| `index.ts` | Entry: re-exports only |
| `types.ts` | Public types, `HumaRouteError`, and the wire shapes (twin of the handler's `ThreadView` and `MessageView`) |
| `useHumaChat.ts` | Entry hook: one thread's messages, send, stop, status |
| `useHumaThreads.ts` | Entry hook: the user's thread list |
| `transport/humaRouteHttp.ts` | UP: one function per handler route, the envelope, `HumaRouteError` |
| `services/messageList.ts` | The list keyed by id, the pending message, `settleWaiting` (match by `answers`) |
| `services/longPollLoop.ts` | The wait: poll with `after`, backoff, stop on 400/401/403/404 |
| `actions/stopAnswer.ts` | Stop, retrying `409 run_not_started` |
| `testing/` | Not published: a stateful fake HumaChat and the real handler served as `fetch` |

The flow of a send (`useHumaChat.ts`): `pendingMessage` → `humaRouteHttp.send` →
`confirmPending` → `longPollLoop` → `mergeMessages` + `settleWaiting` on each batch → `onAnswer`.

Tests (`*.test.tsx`, jsdom) run the hooks against the real `createHumaChatHandler` with
`testing/fakeHumaChatPlatform.ts` behind it, so they check the real wire contract.

# @humanik/sdk

Put a huma in your app. Your server talks to the huma through HumaChat with a service account key.
Server only: it refuses to run in a browser, so the key is never exposed.

```bash
npm install @humanik/sdk
```

```ts
import Humanik from '@humanik/sdk';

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
Full guide: https://docs.humanik.io/docs/humachat/apps

The route handler for your own app (`@humanik/sdk/server`) and the React hooks
(`@humanik/react`) are coming next. Spec: `docs/specs/v1.md` in the repo.

# humachat/

HumaChat as an app (`humanik.humachat`). Spec: `docs/specs/v1.md` section 4. API:
`humanikDocs/content/docs/humachat/apps.mdx`.

| File | Role |
| --- | --- |
| `humachatResource.ts` | Entry. `openDirectMessage(humaId)`, cached per huma; `createGroup`, `group(id)` |
| `groupChat.ts` | A group the app made: `threads`, `messages`, `members`, `get`, `rename`, `delete`, `stopAll` |
| `groupMembersResource.ts` | `group.members`: list, addHuma, remove |
| `directMessage.ts` | The `dm` handle: `threads`, `messages`, `waitForAnswer` |
| `threadsResource.ts` | `dm.threads`: create, list, get, rename, archive, restore, delete, stop, unqueue |
| `messagesResource.ts` | `dm.messages`: send, list, listAll, poll, watch, waitForAnswer |
| `humachatApiShapes.ts` | The API's own shapes, and the paths |
| `actions/stopThread.ts` | Stop, retrying the "not started yet" `409` |
| `services/fileForm.ts` | The form of a send with files |
| `services/normaliseMessage.ts` | API message → `Message` |
| `services/normaliseThread.ts` | API thread → `Thread` (status from `activity` and `queue`) |
| `services/waitForAnswer.ts` | The long-poll loop and answer matching |

Flow of a question: `openDirectMessage` → `threads.create` → `messages.send` (never retried
except on 429) → `waitForAnswer` (polls with `after`, matches on `answers`, returns the outcome).

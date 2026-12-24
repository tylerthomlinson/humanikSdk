# Group chats (sdk 0.7.0, react 0.5.0)

Group chats in a customer's app: the app's users and the humi they pick, in one conversation,
the way a group works on HumaChat's command page. Built on the public API only
(`humanikDocs/openapi/humachat.yaml`: Make a group chat, the member calls, threads, messages
with `mentions`, stop with `officeId`).

## Why it is built this way

- **HumaChat sees one member for all the app's users: the app (its key).** An app key joins
  the group it makes as its owner and adds only humi it holds `huma:use` on. So which of the
  app's users are in which group is the app's to keep, in a `GroupStore`, just as the
  `OwnershipStore` keeps who owns which direct message thread. A user who makes a group is
  added to it; the app shares it with others by calling `groups.add(userId, group)` from its own
  server code. There is no route for it, so the app decides who may join.
- **Who wrote a line travels in the line.** Every send starts with
  `[humanik-from user="<id>"]<name>[/humanik-from]`, so the humi (and staff reading the group in
  HumaChat) know who is talking. On the way back the handler strips it into `author`. The name
  comes from the developer's `author()` callback; the browser never sets it.
- **A send wakes who it mentions, and everyone when it mentions no one**, like a person's message
  on the command page (`@all`, `@Name`). The API itself treats an app's unmentioned message as
  waking nobody (only a `human` member's message goes to everyone, hos-api `everyoneByDefault`),
  but the handler's users are people, so it sends `@all` for them. A huma woken that way is told
  the message was for the whole group and answers only if it is the one to answer.
  `unmentioned: 'nobody'` turns that off. The browser sends huma ids or `'all'`; the handler
  checks each against its `humas` list and adds the name.
- **The browser only ever names humi from the handler's `humas` list.** Create, add, remove and
  mention are refused (`huma_not_allowed`) before HumaChat is called. The app itself can never be
  removed through a route.
- **Threads are shared by the group**, so there is no per-user thread store, and there is no busy
  refusal: HumaChat keeps one queue per huma.
- **The hook is a room, not a question and an answer.** `useHumaGroup` keeps one long-poll open
  while a thread is shown and adds every new line, whoever wrote it, rather than waiting for the
  answer to one message (which is what `useHumaChat` does).

## Client (`@humanikio/sdk`)

| Call | Does |
| --- | --- |
| `humachat.createGroup({ name, description?, humaIds? })` | `POST /group-chats` with `members: [{ memberId, memberType: 'ai' }]` → `GroupChat`. Retried on 429 only |
| `humachat.group(id)` | A `GroupChat` handle, no call |
| `group.get()` / `rename(name)` / `delete()` | `GET` / `PATCH` / `DELETE /group-chats/:id` |
| `group.members.list()` / `addHuma(id)` / `remove(id)` | The member calls. `GroupMember { id, kind: app/huma/person/agent, name, role }` |
| `group.threads.*`, `group.messages.*` | As on a direct message |
| `messages.send({ ..., mentions })` | `Mention = string \| { id, name? }`, `'all'` for everyone → the API's `mentions` objects |
| `threads.stop(id, { humaId })` | Sends `officeId`, needed when more than one huma works |
| `group.stopAll(threadId)` | One stop per huma in `thread.workingBy` |
| `Thread.workingBy` | New on every thread: the activity keys (huma ids) |

## Server (`createHumaGroupHandler`)

Options: `humas` (ids or `{ id, name }`, required), `auth`, `groups` (required), `author`,
`unmentioned` (`all` default, or `nobody`), `limits`, `limiter`, `context`, `maxWait`,
`onError`, and the client or its settings. `memoryGroups()` is for development.

| Route | Does |
| --- | --- |
| `GET /humas` | `HumaOption[]` |
| `GET /groups` · `POST /groups { name, humaIds? }` | The user's groups, newest activity first, each with `faces`: up to three members (humi first, then people; never the app or the user), for a group's picture (since 0.8.0; `[]` when its members could not be read) · make one (201, `faces: []`) |
| `GET /groups/:g` · `PATCH { name }` · `DELETE` | `{ id, name, members: GroupMemberView[] }` · rename for everyone · delete for everyone |
| `POST /groups/:g/members { humaId }` · `DELETE /groups/:g/members/:humaId` | Add (201) · remove a huma |
| `GET /groups/:g/threads` · `POST { title? }` | `GroupThreadView[]` (with `status`, `workingBy`) · new thread |
| `GET /groups/:g/threads/:t` · `PATCH { title }` · `DELETE` | `{ status, archived, progress, workingOn, queued, workingBy }` · rename · archive |
| `GET .../messages` (`?after=&wait=`) | History, or one long-poll; `GroupMessageView` adds `author { name, isYou }` and `huma { id, name }`. Since 0.7.1 a person writing in HumaChat itself (the app was put in a group a person made) is `role: 'user'` with `author` from the sender name, `isYou` when their user id is the viewer's |
| `POST .../messages { text, mentions?, page? }` | 202 `{ threadId, messageId, message }`; `:t = new` makes the thread |
| `POST .../stop { humaId? }` | `{ stopped: humaId[] }`; without `humaId`, every working huma |

Every route with `:g` first checks `groups.isIn(user, g)`: not in it is `404 not_found`, with no
HumaChat call. Error codes as the chat handler, plus `huma_not_allowed` (400, not on the `humas`
list, no HumaChat call) and `huma_refused` (HumaChat's own 400 or 403 on a create or an add:
already in the group, archived, or no `huma:use`).

## React (`@humanikio/react`)

- `useHumaGroups({ api })` → `{ groups, humas, create, refresh, status, error }`. Reads again every
  `refreshInterval` (30 s) while the tab is shown.
- `useHumaGroup({ api, groupId, threadId? })` → `{ group, members, humas, threads, threadId,
  select, messages, send, stop, working, draft, addHuma, removeHuma, rename, remove,
  renameThread, archiveThread, refresh, status, error }`. `send(text, { mentions? })` reads
  `@all` / `@Name` from the text when `mentions` is left out (`mentionsIn`, exported).
  `statusInterval` (3 s) while a huma works or for 20 s after a send; `idleInterval` (30 s)
  otherwise, which also reads threads and members. Both loops pause while the tab is hidden.

## Group faces (0.8.0, 2026-12-23)

Tyler asked for the command page's group picture in apps too. The console draws a group as up to
three member faces (ChatAvatar `Cluster`). An app's list had only `{ id, name }`, so it could not
draw that without opening every group.

- **Server:** `GET /groups` reads each listed group's members (`group.members.list()`), at most 4 at
  a time, and keeps three: humi first, then people. The app and the signed-in user are left out. A
  group whose members cannot be read gets `faces: []`; the list itself does not fail. Read per
  list call, never cached.
- **React:** `GroupAvatar` draws `faces` (or `useHumaGroup`'s `members`) the way the console does;
  `HumaAvatar` and `PersonAvatar` are exported with it. They are copies of hos-frontend
  `components/huma/` (headed COPIED), with inline styles in place of Tailwind classes and the
  animation CSS added to the page once by `faceStyles.ts`. The same id gives the same face as in
  the console.

# Files in chat (sdk 0.10.0, react 0.8.0)

A user drops, pastes or picks files and sends them with a message, as in HumaChat's console. The
huma reads them. Files a huma or a person posts come back on `attachment`.

## Why it is built this way

- **One file is one message.** HumaChat stores an album as one message for each file, sharing
  `album.id` (the id of the first, which holds the text). The SDK keeps that shape, so an answer,
  a poll and a reload all see the same lines. An answer names the album's first message.
- **Off by default on the handlers.** An upload is held in the server's memory while it is passed
  on, so an app turns it on with `files`, never by upgrading.
- **The same send route.** `POST /threads/:id/messages` takes JSON, or a form with the same fields
  plus `files`. Ownership, limits, `context` and the busy check are the same for both.
- **The link goes to the browser.** `attachment.url` is a signed link: an `<img>` cannot send a
  sign-in header. Anyone who has the link can open the file until the link expires.
- **`useFileTray` holds state, not looks.** The drawn tray is in the embedded components (`embedded.md`).

## Client

`messages.send({ threadId, content?, files })` calls `POST /group-chats/:id/messages/attachment`.
A `FileInput` is a `File`, or `{ name, data, type? }`. `SentMessage.messages` is every stored line.
Retried on `429` only. Timeout: at least 5 minutes.

## Handlers (`createHumaChatHandler`, `createHumaGroupHandler`)

`files: true`, or `{ maxFiles, maxFileBytes, maxTotalBytes }`. HumaChat's limits (20, 50 MB,
100 MB) are the default and the most.

| Status | `error` | When |
| --- | --- | --- |
| 400 | `files_not_allowed` | `files` is off |
| 400 | `too_many_files` | Over `maxFiles` |
| 413 | `files_too_large` | One file, or all together, over the limit. A declared size over it is refused before the form is read |

A send with files answers `{ threadId, messageId, messages }`. With no text, a new thread takes the
first file's name. The Express adapter streams the form's bytes, also behind `express.json()`.

## React

`send(text, { files })` on `useHumaChat` and `useHumaGroup`: a line for each file shows at once from
the browser's copy, and the stored lines take their place. `useFileTray(limits)` gives `files`,
`leftOut`, `add`, `remove`, `clear`, `isDragging`, `dropProps` and `onPaste`.

## Not in it

Upload progress, files from a namespace's buckets (`files` on `POST /messages`), and the zip
download.

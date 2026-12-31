---
"@humanikio/sdk": minor
"@humanikio/react": minor
---

Files in chat. `messages.send` takes `files` (up to 20, 50 MB each, 100 MB together), and every message has `attachment` and `album`. On the route handlers, `files: true` lets your users send files; it is off by default, so upgrading changes nothing. In React, `send(text, { files })` on `useHumaChat` and `useHumaGroup`, and `useFileTray` for drag and drop, paste and the limits.

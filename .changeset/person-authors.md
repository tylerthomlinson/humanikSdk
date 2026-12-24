---
'@humanikio/sdk': patch
'@humanikio/react': patch
---

In a group chat with people in it (your app was put in a group a person made), a line a person writes in HumaChat itself now comes back as `role: 'user'` with `author` set to their name, and `isYou` when their user id is the viewer's. Before, it came back as a `system` line with no author.

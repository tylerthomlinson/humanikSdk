# embedded

`@humanikio/react/embedded`: ready-made components over the plain hooks. Spec:
`docs/specs/embedded.md`.

| File | Role |
| --- | --- |
| `index.ts` | Entry: re-exports only |
| `HumaDock.tsx` | Entry component: the corner button and the side panel; which huma is open, working, replied |
| `HumaChatPanel.tsx` | Entry component: one huma's chat in a box of the page |
| `types.ts` | Public types |
| `dock/` | `DockButton` (the corner), `HumaPicker` (the list), `SearchBox`, `dockMemory` (sessionStorage) |
| `chat/` | `Conversation` (header, messages, box), `useEmbeddedChat` (the two hooks joined), `Composer`, `MessageBubble`, `CopyButton`, `ThreadSwitcher`, `messageLines` (albums), `useChatScroll` |
| `markdown/` | `parseMarkdown`, `parseInline` → a tree, drawn by `Markdown` as React elements |
| `words/` | Error codes, platform lines, sizes and times in words |
| `styles/` | `EmbeddedRoot` (theme and `<style>`), `embeddedCss`, `icons` |

**Where it comes from.** The button, panel and list follow the Humanik console (hos-frontend
`WorkspaceNovaFab`, `dongle/CommandDongleButton`, `SidePanelHumaPicker`). The console does not run on
this package, so a feature added there is added here by hand. Files there carry a note that says so.

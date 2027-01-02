# Embedded humas (react 0.9.0)

Ready-made components on top of the plain hooks, in their own entry, `@humanikio/react/embedded`.
`HumaDock` is the corner button and side panel of the Humanik console, for any app. `HumaChatPanel`
is one huma's chat in a box of a page. The hooks stay as they are.

## Why it is built this way

- **The app defines the humas.** `humas` is a fixed list, and each entry's `api` is a
  `createHumaChatHandler` with its own `humaId` on the server. The browser sends no huma id, so a
  person can reach only the humas the app mounted. The console lists every huma a person may see;
  an app's users must not get that.
- **A second entry.** An app that uses only the hooks loads none of this.
- **No stylesheet to import, no CSS framework.** The styles are in a `<style>` inside the root
  element, so the server's HTML is styled at once. Classes start with `hk-`, colours are
  `--hk-…` variables.
- **No dependency.** Markdown is parsed here and drawn as React elements, never as HTML. No portal,
  because that would need `react-dom`: the dock is mounted beside the page, outside any element
  with a `transform`.
- **A chat outlives the panel.** The conversation stays mounted while the panel is closed, and while
  its huma works after the person picked another. That is how "working" and "replied" are known with
  no new server route. Nothing is requested before the first open.

## `HumaDock`

| Prop | | |
| --- | --- | --- |
| `humas` | required | `EmbeddedHuma[]`: `id`, `name`, `api`, and optional `description`, `group`, `faceSeed`, `intro`, `starters`. One huma: no list |
| `headers`, `fetch` | optional | As on the hooks |
| `files` | `false` | `true`, or the limits of the handler's `files`. Both sides must be on |
| `page` | the page's path | Sent with each message for `context()` |
| `hidden` | `false` | Show nothing, and keep chats going. For a page that has its own chat |
| `storageKey` | `default` | Separates what the tab remembers, for example by signed-in user |
| `theme` | `dark` | Or `light` |
| `className`, `style` | optional | On the root, a place for the variables |

Button states, in the order the words show: `Replied` (an answer not seen yet), `Working on it`, the
last huma. A click opens the huma that replied, else the last one, else the list.

Remembered for this browser tab (`sessionStorage`, `humanik:dock:{storageKey}`): the last huma, its
open chat, and which humas were working. Ids only. An answer that came during a reload is marked
as replied.

Escape closes an open menu first, then the panel. Under 480px the panel is the whole width.

## `HumaChatPanel`

`huma`, `initialThreadId`, `onThreadChange`, `onAnswer`, and the same `headers`, `fetch`, `files`,
`page`, `theme`, `className` and `style`. It fills its parent.

## Variables

`--hk-bg`, `--hk-fg`, `--hk-surface`, `--hk-dim`, `--hk-border`, `--hk-danger`, `--hk-working`,
`--hk-replied`, `--hk-font`, `--hk-mono`, `--hk-width` (440px), `--hk-right` and `--hk-bottom` (16px),
`--hk-z` (70).

## Not in it

Groups, renaming and archiving chats, opening the panel from code with a message, and the steps of a
run (HumaChat has no public route for them).

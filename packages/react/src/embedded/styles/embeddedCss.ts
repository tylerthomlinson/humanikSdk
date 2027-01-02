/**
 * The stylesheet of the embedded components. No CSS framework: an app may have none, or its own.
 *
 * - Every class starts with `hk-`. Resets use `:where()`, so they weigh nothing against the rules
 *   below and never touch the app's own elements.
 * - An app changes the look with `--hk-…` variables, on `:root` or the `style` prop. Inside, rules
 *   read the `--_…` twins, which fall back to the theme's colour.
 * - z-index 70, as in the console: above a page and its bars, under a blocking dialog.
 */

export const EMBEDDED_CSS = `
.hk-root {
  --_bg: var(--hk-bg, #111113); --_fg: var(--hk-fg, #fafafa);
  --_surface: var(--hk-surface, #1f1f23); --_dim: var(--hk-dim, #a1a1aa);
  --_border: var(--hk-border, #2e2e33); --_danger: var(--hk-danger, #fca5a5);
  --_work: var(--hk-working, #a78bfa); --_new: var(--hk-replied, #60a5fa);
  --_hover: color-mix(in srgb, var(--_fg) 9%, transparent);
  --huma-ring: var(--_bg);
  color: var(--_fg); font-family: var(--hk-font, inherit); font-size: 15px; line-height: 1.5; text-align: left;
}
.hk-root[data-hk-theme="light"] {
  --_bg: var(--hk-bg, #ffffff); --_fg: var(--hk-fg, #18181b);
  --_surface: var(--hk-surface, #f1f1f4); --_dim: var(--hk-dim, #62626b);
  --_border: var(--hk-border, #dedee3); --_danger: var(--hk-danger, #b91c1c);
  --_work: var(--hk-working, #7c3aed); --_new: var(--hk-replied, #2563eb);
}
:where(.hk-root, .hk-root *) { box-sizing: border-box; }
:where(.hk-root) :where(button) { appearance: none; margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: inherit; cursor: pointer; }
:where(.hk-root) :where(button:disabled) { cursor: default; opacity: .45; }
:where(.hk-root) :where(p, h2, h3, ul, ol, pre, blockquote, hr) { margin: 0; padding: 0; font: inherit; }
:where(.hk-root) :where(button, a, [tabindex="0"]):focus-visible { outline: 2px solid var(--_work); outline-offset: 2px; }
.hk-root [hidden] { display: none !important; }
.hk-root .hk-icon { flex: none; display: block; }
.hk-fill { height: 100%; min-height: 0; background: var(--_bg); }
.hk-grow { flex: 1 1 0; min-width: 0; }
.hk-dim { color: var(--_dim); font-size: 12px; }
.hk-note { color: var(--_dim); font-size: 13px; text-align: center; padding: 6px 12px; }
.hk-middle { margin: auto; }

.hk-dock-button {
  position: fixed; z-index: var(--hk-z, 70); right: var(--hk-right, 16px);
  bottom: calc(var(--hk-bottom, 16px) + env(safe-area-inset-bottom, 0px));
  display: flex; align-items: center; justify-content: center; width: 48px; height: 48px;
  border: 1px solid var(--_border); border-radius: 50%; background: var(--_surface);
  box-shadow: 0 8px 24px rgb(0 0 0 / .35); transition: transform .2s;
}
.hk-dock-button:hover { transform: scale(1.05); }
.hk-peek {
  position: absolute; right: calc(100% + 8px); display: flex; flex-direction: column; padding: 6px 14px;
  border: 1px solid var(--_border); border-radius: 99px; background: var(--_bg); line-height: 1.3;
  text-align: right; white-space: nowrap; pointer-events: none; opacity: 0; transform: translateX(4px);
  transition: opacity .15s, transform .15s;
}
.hk-dock-button:focus-visible .hk-peek { opacity: 1; transform: none; }
@media (hover: hover) { .hk-dock-button:hover .hk-peek { opacity: 1; transform: none; } }
.hk-peek-who { font-size: 12px; font-weight: 500; }
.hk-peek-what { font-size: 11px; color: var(--_dim); }
.hk-ring { position: absolute; inset: -5px; border: 2px solid transparent; border-top-color: var(--_work); border-right-color: var(--_work); border-radius: 50%; pointer-events: none; animation: hk-turn 1s linear infinite; }
.hk-dot { position: absolute; top: -2px; right: -2px; width: 13px; height: 13px; border: 2px solid var(--_bg); border-radius: 50%; background: var(--_new); }
@keyframes hk-turn { to { transform: rotate(360deg); } }

.hk-dock-panel {
  position: fixed; z-index: var(--hk-z, 70); top: 0; right: 0; width: var(--hk-width, 440px); max-width: 100vw;
  height: 100vh; height: 100dvh; border-left: 1px solid var(--_border); background: var(--_bg); outline: none;
  visibility: hidden; transform: translateX(100%);
  transition: transform .2s cubic-bezier(.4, 0, 1, 1), visibility 0s .2s;
}
.hk-dock-panel[data-open] { visibility: visible; transform: none; box-shadow: 0 0 48px rgb(0 0 0 / .4); transition: transform .25s cubic-bezier(.16, 1, .3, 1); }
.hk-session { height: 100%; }
@media (max-width: 480px) { .hk-dock-panel { width: 100vw; border-left: 0; } }

.hk-chat { position: relative; display: flex; flex-direction: column; height: 100%; min-width: 0; min-height: 0; }
.hk-header { display: flex; flex: none; align-items: center; gap: 8px; height: 56px; padding: 0 12px; border-bottom: 1px solid var(--_border); }
.hk-title { flex: 0 1 auto; min-width: 48px; overflow: hidden; font-size: 15px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.hk-icon-button { display: flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; color: var(--_dim); transition: background .15s, color .15s; }
.hk-icon-button:hover:enabled { background: var(--_hover); color: var(--_fg); }

/* Gives way before the huma's name does. */
.hk-threads { position: relative; display: flex; flex: 0 1000 auto; align-items: center; min-width: 84px; }
.hk-threads-open { display: flex; align-items: center; gap: 4px; min-width: 0; height: 32px; padding: 0 8px; border-radius: 8px; color: var(--_dim); font-size: 13px; }
.hk-threads-open:hover:enabled { background: var(--_hover); color: var(--_fg); }
.hk-threads-open > span { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hk-threads-list { position: absolute; z-index: 3; top: calc(100% + 4px); right: 0; width: 280px; max-width: calc(100vw - 72px); max-height: 320px; overflow-y: auto; padding: 4px; border: 1px solid var(--_border); border-radius: 12px; background: var(--_bg); box-shadow: 0 12px 32px rgb(0 0 0 / .35); }
.hk-threads-list > button { display: block; width: 100%; padding: 7px 12px; border-radius: 8px; }
.hk-threads-list > button:hover, .hk-threads-list > button[aria-current] { background: var(--_hover); }
.hk-thread-title { display: block; overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.hk-live { margin-left: 8px; color: var(--_work); }

.hk-picker { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; }
.hk-search { flex: none; height: 38px; margin: 12px 12px 4px; padding: 0 14px; overflow: hidden; border: 1px solid var(--_border); border-radius: 19px; font-size: 14px; line-height: 36px; white-space: nowrap; cursor: text; }
.hk-search:empty::before { content: attr(data-placeholder); color: var(--_dim); pointer-events: none; }
.hk-picker-list { flex: 1 1 0; min-height: 0; overflow-y: auto; padding: 8px; }
.hk-picker-group { padding: 12px 12px 4px; color: var(--_dim); font-size: 12px; font-weight: 500; }
.hk-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 9px 12px; border-radius: 14px; transition: background .15s; }
.hk-row:hover { background: var(--_hover); }
.hk-row-text { flex: 1 1 0; min-width: 0; }
.hk-row-name, .hk-row-line { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hk-row-name { font-weight: 500; }
.hk-row-line { color: var(--_dim); font-size: 13px; }
.hk-row-replied { flex: none; color: var(--_new); font-size: 12px; font-weight: 500; }

.hk-scroll { flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.hk-messages { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 768px; min-height: 100%; margin: 0 auto; padding: 20px 16px; }
.hk-older { align-self: center; padding: 4px 12px; border: 1px solid var(--_border); border-radius: 99px; color: var(--_dim); font-size: 12px; }
.hk-day { display: flex; align-items: center; gap: 12px; color: var(--_dim); font-size: 11px; }
.hk-day::before, .hk-day::after { content: ""; flex: 1; height: 1px; background: var(--_border); }
.hk-mine, .hk-theirs { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hk-mine { align-items: flex-end; }
.hk-mine[data-pending] { opacity: .7; }
.hk-theirs { align-items: flex-start; }
.hk-bubble { max-width: 92%; min-width: 0; padding: 10px 16px; border-radius: 22px; overflow-wrap: anywhere; }
.hk-mine .hk-bubble { max-width: 85%; background: var(--_fg); color: var(--_bg); white-space: pre-wrap; }
.hk-theirs .hk-bubble { background: var(--_surface); }
.hk-draft { opacity: .85; }
.hk-stopped { margin-top: 8px; }
.hk-meta { display: flex; align-items: center; gap: 8px; height: 20px; padding: 0 8px; color: var(--_dim); font-size: 11px; }
@media (hover: hover) { .hk-meta { opacity: 0; transition: opacity .15s; } .hk-theirs:hover .hk-meta, .hk-theirs:focus-within .hk-meta { opacity: 1; } }
.hk-copy { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 6px; color: var(--_dim); font-size: 11px; }
.hk-copy:hover { background: var(--_hover); color: var(--_fg); }
.hk-working { display: flex; align-items: center; gap: 8px; color: var(--_dim); font-size: 13px; }
.hk-elapsed { font-variant-numeric: tabular-nums; }
.hk-empty { display: flex; flex-direction: column; align-items: center; max-width: 340px; padding: 24px 0; text-align: center; }
.hk-empty h3 { margin-top: 18px; font-size: 16px; font-weight: 500; }
.hk-empty p { margin-top: 6px; color: var(--_dim); font-size: 13px; }
.hk-starters { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 18px; }
.hk-starters button { padding: 6px 12px; border: 1px solid var(--_border); border-radius: 18px; color: var(--_dim); font-size: 13px; text-align: center; }
.hk-starters button:hover:enabled { background: var(--_hover); color: var(--_fg); }

.hk-files { display: flex; flex-direction: column; gap: 6px; width: 85%; max-width: 416px; }
.hk-images { display: grid; gap: 6px; }
.hk-images[data-many] { grid-template-columns: 1fr 1fr; }
.hk-images a { display: block; overflow: hidden; border: 1px solid var(--_border); border-radius: 18px; background: var(--_surface); }
.hk-images img { display: block; width: 100%; max-height: 384px; object-fit: cover; }
.hk-images[data-many] img { aspect-ratio: 1; }
.hk-files video, .hk-files audio { display: block; width: 100%; border-radius: 18px; }
.hk-file { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--_border); border-radius: 18px; color: inherit; text-decoration: none; }
.hk-file:hover { background: var(--_hover); }
.hk-file > span { min-width: 0; }
.hk-file-name { display: block; overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.hk-drop { position: absolute; z-index: 5; inset: 0; padding: 12px; pointer-events: none; }
.hk-drop > div { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; height: 100%; border: 2px dashed var(--_dim); border-radius: 16px; background: color-mix(in srgb, var(--_bg) 85%, transparent); font-size: 14px; font-weight: 600; }

.hk-foot { flex: none; width: 100%; max-width: 768px; margin: 0 auto; padding: 8px 12px calc(12px + env(safe-area-inset-bottom, 0px)); }
.hk-error { margin-bottom: 8px; padding: 8px 12px; border: 1px solid var(--_border); border-radius: 10px; color: var(--_dim); font-size: 13px; }
.hk-error[data-failure] { border-color: color-mix(in srgb, var(--_danger) 40%, transparent); color: var(--_danger); }
.hk-left-out { margin-bottom: 6px; color: var(--_danger); font-size: 12px; overflow-wrap: anywhere; }
.hk-tray { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; list-style: none; }
.hk-tray li { display: flex; align-items: center; gap: 8px; max-width: 100%; padding: 3px 4px 3px 12px; border: 1px solid var(--_border); border-radius: 99px; font-size: 13px; }
.hk-tray-name { min-width: 0; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hk-tray .hk-dim { flex: none; }
.hk-tray button { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; }
.hk-tray button:hover { background: var(--_hover); }
.hk-composer { display: flex; align-items: flex-end; gap: 6px; padding: 6px; border: 1px solid var(--_border); border-radius: 27px; background: color-mix(in srgb, var(--_surface) 50%, transparent); }
.hk-composer:focus-within { border-color: var(--_dim); }
.hk-composer[data-disabled] { opacity: .6; }
.hk-composer textarea { flex: 1 1 0; min-width: 0; margin: 0; padding: 10px 8px; border: 0; outline: 0; background: none; box-shadow: none; color: inherit; font: inherit; line-height: 20px; resize: none; }
.hk-composer textarea::placeholder { color: var(--_dim); opacity: 1; }
/* Under 16px, iOS zooms the page in when the box gets the focus. */
@media (pointer: coarse) { .hk-composer textarea, .hk-search { font-size: 16px; } }
.hk-round { display: flex; flex: none; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; color: var(--_dim); }
.hk-round:hover:enabled { background: var(--_hover); color: var(--_fg); }
.hk-round.hk-send, .hk-round.hk-send:hover:enabled { background: var(--_fg); color: var(--_bg); }
.hk-round.hk-stop { background: var(--_hover); color: var(--_fg); }
.hk-stop > span { width: 13px; height: 13px; border-radius: 3px; background: currentColor; }

.hk-md { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.hk-md-heading { margin-top: 4px; font-weight: 600; line-height: 1.35; }
.hk-md-heading[data-level="1"] { font-size: 17px; }
.hk-md-heading[data-level="2"] { font-size: 16px; }
.hk-md strong { font-weight: 600; }
.hk-md a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.hk-md hr { width: 100%; height: 1px; border: 0; background: var(--_border); }
.hk-md blockquote { display: flex; flex-direction: column; gap: 8px; padding-left: 12px; border-left: 2px solid var(--_border); color: var(--_dim); }
.hk-md ul { padding-left: 20px; list-style: disc; }
.hk-md ol { padding-left: 24px; list-style: decimal; }
.hk-md li + li { margin-top: 4px; }
.hk-md li > div { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hk-md [data-tasks] { padding-left: 0; list-style: none; }
.hk-md [data-tasks] > li { display: flex; gap: 8px; }
.hk-md-check { display: flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; margin-top: 3px; border: 1px solid var(--_dim); border-radius: 4px; }
.hk-md code { padding: 1px 5px; border-radius: 5px; background: var(--_hover); font-family: var(--hk-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: .86em; }
.hk-md-code { overflow: hidden; border: 1px solid var(--_border); border-radius: 12px; background: var(--_bg); }
.hk-md-code > div { display: flex; align-items: center; justify-content: space-between; height: 30px; padding: 0 6px 0 12px; border-bottom: 1px solid var(--_border); color: var(--_dim); font-size: 11px; }
.hk-md-code pre { overflow-x: auto; padding: 10px 12px; font-size: 12.5px; line-height: 1.55; overflow-wrap: normal; white-space: pre; }
.hk-md-code pre code { padding: 0; background: none; font-size: inherit; }
.hk-md-table { max-width: 100%; overflow-x: auto; border: 1px solid var(--_border); border-radius: 8px; }
.hk-md-table table { width: 100%; border-collapse: collapse; font-size: 13px; overflow-wrap: normal; }
.hk-md-table th, .hk-md-table td { padding: 6px 12px; vertical-align: top; }
.hk-md-table th { background: var(--_hover); font-weight: 500; white-space: nowrap; }
.hk-md-table tr + tr td, .hk-md-table tbody tr:first-child td { border-top: 1px solid var(--_border); }

@media (prefers-reduced-motion: reduce) {
  .hk-root *, .hk-root *::before, .hk-root *::after { animation-duration: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important; }
}
`;

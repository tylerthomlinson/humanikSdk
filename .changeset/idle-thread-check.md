---
"@humanikio/react": patch
---

`useHumaThreads` now also reads the list every `idleInterval` ms (default 60000) while every thread is idle, so work a schedule or another caller starts shows in the list. No check runs while the browser tab is hidden, and one runs at once when the tab is shown again. `idleInterval: 0` turns the idle check off.

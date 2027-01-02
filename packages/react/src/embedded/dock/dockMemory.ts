/**
 * What the dock remembers in this browser tab (sessionStorage `humanik:dock:{key}`): the last huma,
 * its open chat, and whether an answer was still coming. Per tab, like the console's
 * (hos-frontend lib/dongle/lastChat.ts), so two tabs can hold two chats.
 *
 * Ids only, never words from a chat. Blocked storage is not an error: nothing is remembered.
 */

export interface DockMemory {
  humaId: string | null;
  /** The chat last open with each huma. */
  threads: Record<string, string>;
  /** Humas that were still working when this was written: picked up again after a reload. */
  working: string[];
}

const EMPTY: DockMemory = { humaId: null, threads: {}, working: [] };
const keyOf = (key: string) => `humanik:dock:${key}`;

export function readDockMemory(key: string): DockMemory {
  try {
    const raw = window.sessionStorage.getItem(keyOf(key));
    if (!raw) return EMPTY;
    const m = JSON.parse(raw) as Partial<DockMemory> | null;
    return {
      humaId: typeof m?.humaId === 'string' ? m.humaId : null,
      threads: m?.threads && typeof m.threads === 'object' ? m.threads : {},
      working: Array.isArray(m?.working) ? m.working : [],
    };
  } catch {
    return EMPTY;
  }
}

export function writeDockMemory(key: string, memory: DockMemory): void {
  try {
    window.sessionStorage.setItem(keyOf(key), JSON.stringify(memory));
  } catch {
    // Storage is blocked or full: the dock works, it only forgets on a reload.
  }
}

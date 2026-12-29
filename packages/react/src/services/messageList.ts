/**
 * The message list `useHumaChat` keeps: keyed by id (a repeated poll or a reload never
 * duplicates a line), oldest first, with the user's own message shown before the server has it.
 */

import type { HumaChatMessage, MessageView } from '../types.js';

let localCounter = 0;

/** The user's own message, shown the moment it is sent, under a temporary id. */
export function pendingMessage(text: string): HumaChatMessage {
  localCounter += 1;
  return {
    id: `local_${Date.now().toString(36)}_${localCounter}`,
    role: 'user',
    content: text,
    createdAt: new Date().toISOString(),
    answers: [],
    systemLine: null,
    passedOn: null,
    stopped: false,
    pending: true,
  };
}

/**
 * Adds lines from the server (oldest first): a known id is replaced in place. A new one goes before
 * the line that follows it in `incoming`, when that one is on screen already (it was posted before
 * the user's last message but read after it), else at the end. Never by time: the user's own line
 * carries the browser's clock.
 */
export function mergeMessages(list: HumaChatMessage[], incoming: MessageView[]): HumaChatMessage[] {
  if (incoming.length === 0) return list;
  const next = list.slice();
  let before = next.length;
  for (let k = incoming.length - 1; k >= 0; k--) {
    const view: HumaChatMessage = { ...incoming[k]!, pending: false };
    const i = next.findIndex((m) => m.id === view.id);
    if (i === -1) next.splice(before, 0, view);
    else {
      next[i] = view;
      before = i;
    }
  }
  return next;
}

/** The stored id replaces the temporary one, in the same place. */
export function confirmPending(list: HumaChatMessage[], localId: string, messageId: string): HumaChatMessage[] {
  // The poll may have brought the stored copy back first; then the temporary one just goes.
  if (list.some((m) => m.id === messageId)) return list.filter((m) => m.id !== localId);
  return list.map((m) => (m.id === localId ? { ...m, id: messageId, pending: false } : m));
}

export function dropMessage(list: HumaChatMessage[], id: string): HumaChatMessage[] {
  return list.filter((m) => m.id !== id);
}

/**
 * Settles the waits that `m` ends, and says whether it ended any. A line ends the wait for each
 * id it names in `answers` (never by position). A `run_not_started` line with no `answers` ends
 * the newest wait: the platform posts it with no reference today (spec 9.1 #3), as the answer to
 * the send it refused. Not a wait in `unread`: its own message comes later in the thread, so the line is
 * about something older. Nor a line read before (`isNew` false): the thread is read whole again at times.
 */
export function settleWaiting(waiting: Set<string>, m: MessageView, unread: ReadonlySet<string> = new Set(), isNew = true): boolean {
  if (m.role === 'user') return false;
  let hit = false;
  for (const id of [...waiting]) {
    if (m.answers.includes(id)) {
      waiting.delete(id);
      hit = true;
    }
  }
  if (!hit && isNew && m.systemLine?.kind === 'run_not_started' && m.answers.length === 0) {
    const newest = [...waiting].filter((id) => !unread.has(id)).pop();
    if (newest !== undefined) hit = waiting.delete(newest);
  }
  return hit;
}

/** The newest of the user's own messages that nothing in the list answers yet. */
export function unansweredUserMessage(list: MessageView[]): MessageView | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]!;
    if (m.role !== 'user') continue;
    const answered = list.slice(i + 1).some((later) => later.role !== 'user' && later.answers.includes(m.id));
    return answered ? null : m;
  }
  return null;
}

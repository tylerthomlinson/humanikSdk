/**
 * The message list `useHumaChat` keeps: keyed by id (a repeated poll or a reload never
 * duplicates a line), oldest first, with the user's own message shown before the server has it.
 */

import type { HumaChatMessage, MessageView } from '../types.js';
import { localFileLines, localLineId } from './localFiles.js';

let localCounter = 0;

/** The user's own message, shown the moment it is sent, under a temporary id: one line for each file. */
export function pendingMessages(text: string, files: File[] = []): HumaChatMessage[] {
  localCounter += 1;
  const id = `local_${Date.now().toString(36)}_${localCounter}`;
  const createdAt = new Date().toISOString();
  return localFileLines(files, id).map((line, i) => ({
    id: localLineId(id, i),
    role: 'user',
    content: i === 0 ? text : '',
    createdAt,
    answers: [],
    systemLine: null,
    passedOn: null,
    stopped: false,
    ...line,
    pending: true,
  }));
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

/**
 * The stored lines replace the temporary ones, in the same place. `stored`: from a send with files;
 * without it the one line keeps what it shows and takes the stored id.
 */
export function confirmPending<M extends HumaChatMessage>(list: M[], local: M[], messageId: string, stored?: Array<Omit<M, 'pending'>>): M[] {
  const lines = stored?.length ? stored.map((m) => ({ ...m, pending: false }) as M) : [{ ...local[0]!, id: messageId, pending: false }];
  // The poll may have brought a stored copy back first; then the temporary one just goes.
  const fresh = lines.filter((l) => !list.some((m) => m.id === l.id));
  return list.flatMap((m) => (m.id === local[0]!.id ? fresh : local.some((l) => l.id === m.id) ? [] : [m]));
}

export function dropMessages<M extends HumaChatMessage>(list: M[], gone: M[]): M[] {
  return list.filter((m) => !gone.some((g) => g.id === m.id));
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

/**
 * The newest of the user's own messages that nothing in the list answers yet. For files sent
 * together that is the album's first line: the huma's answer names it, not the others.
 */
export function unansweredUserMessage(list: MessageView[]): MessageView | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]!;
    if (m.role !== 'user') continue;
    const first = (m.album && list.find((x) => x.id === m.album!.id)) || m;
    const answered = list.slice(i + 1).some((later) => later.role !== 'user' && later.answers.some((id) => id === m.id || id === first.id));
    return answered ? null : first;
  }
  return null;
}

/** An older page goes above everything on screen. Files of one album can be on both sides of the join. */
export function prependOlder<M extends HumaChatMessage>(list: M[], older: Array<Omit<M, 'pending'>>): M[] {
  const have = new Set(list.map((m) => m.id));
  const fresh = older.filter((m) => !have.has(m.id)).map((m) => ({ ...m, pending: false }) as M);
  return fresh.length === 0 ? list : albumsInOrder([...fresh, ...list]);
}

function albumsInOrder<M extends HumaChatMessage>(list: M[]): M[] {
  const albums = new Map<string, M[]>();
  for (const m of list) if (m.album) albums.set(m.album.id, [...(albums.get(m.album.id) ?? []), m]);
  return list.flatMap((m) => {
    if (!m.album) return [m];
    const files = albums.get(m.album.id);
    albums.delete(m.album.id);
    return files ? files.sort((a, b) => a.album!.index - b.album!.index) : [];
  });
}

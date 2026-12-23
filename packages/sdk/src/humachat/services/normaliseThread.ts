/**
 * Turns the API's thread into the SDK's `Thread`, with `status`, `workingOn`, `queued` and
 * `progress` (the huma's text so far, since 0.4.0) read from `activity` and `queue`. In an app's direct message only one huma works, so any entry
 * counts, whether it is keyed by the huma's id or by its office's id.
 */

import type { Thread, ThreadProgress } from '../../types.js';
import type { ApiThread } from '../humachatApiShapes.js';

export function normaliseThread(raw: ApiThread): Thread {
  const workingOn: string[] = [];
  // Who is working: the activity keys, a huma's id (or, for a huma on an office, the office's).
  const workingBy = Object.entries(raw.activity ?? {}).filter(([, a]) => !!a).map(([key]) => key);
  let working = false;
  let progress: ThreadProgress | null = null;
  for (const a of Object.values(raw.activity ?? {})) {
    if (!a) continue;
    working = true;
    if (!progress && typeof a.progress?.text === 'string' && a.progress.text) {
      progress = { text: a.progress.text, updatedAt: typeof a.progress.updatedAt === 'string' ? a.progress.updatedAt : '' };
    }
    for (const id of a.messageIds?.length ? a.messageIds : [a.messageId]) {
      if (typeof id === 'string' && !workingOn.includes(id)) workingOn.push(id);
    }
  }

  const queued: string[] = [];
  for (const list of Object.values(raw.queue ?? {})) {
    for (const q of list ?? []) {
      if (typeof q?.messageId === 'string' && !queued.includes(q.messageId)) queued.push(q.messageId);
    }
  }

  return {
    id: raw.id,
    name: raw.name ?? '',
    archived: raw.archived === true,
    createdAt: raw.createdAt ?? null,
    lastMessageAt: raw.lastMessageAt ?? null,
    status: working ? 'working' : queued.length > 0 ? 'queued' : 'idle',
    workingOn,
    workingBy,
    queued,
    progress,
    raw,
  };
}

/** The `queue` key (huma or office id) a waiting message is filed under, for unqueueing it. */
export function queueKeyOf(raw: ApiThread, messageId: string): string | null {
  for (const [key, list] of Object.entries(raw.queue ?? {})) {
    if ((list ?? []).some((q) => q?.messageId === messageId)) return key;
  }
  return null;
}

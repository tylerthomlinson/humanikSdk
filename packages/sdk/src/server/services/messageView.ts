/**
 * A message as the browser sees it (spec section 5.2). Sender ids and app and service account
 * fields never cross this line; the context prefix is stripped from the user's own lines.
 */

import type { Album, Attachment, Message, MessageAuthor, PassedOn, SystemLine } from '../../types.js';
import { stripContext } from './contextLine.js';

export interface MessageView {
  id: string;
  /** `app` → `user`, `huma` and `agent` → `assistant`, a staff member's line → `system`. */
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  answers: string[];
  systemLine: SystemLine | null;
  /** Another huma's answer, passed on. The name only: no id crosses this line. */
  passedOn: PassedOn | null;
  stopped: boolean;
  /** The file on this message, with its signed link. Since 0.10.0. */
  attachment: Attachment | null;
  /** Files sent together: one message each, the text on the first. Since 0.10.0. */
  album: Album | null;
}

function roleOf(from: MessageAuthor): MessageView['role'] {
  if (from === 'app') return 'user';
  if (from === 'human') return 'system';
  return 'assistant';
}

export function toMessageView(message: Message): MessageView {
  return {
    id: message.id,
    role: roleOf(message.from),
    content: message.from === 'app' ? stripContext(message.content) : message.content,
    createdAt: message.createdAt,
    answers: message.answers,
    systemLine: message.systemLine,
    passedOn: message.passedOn,
    stopped: message.stopped,
    attachment: message.attachment,
    album: message.album,
  };
}

/** An album's messages share one time, so the API may list them in any order: put them in theirs. */
export function albumsInOrder(messages: Message[]): Message[] {
  const out: Message[] = [];
  const done = new Set<string>();
  for (const m of messages) {
    if (!m.album) out.push(m);
    else if (!done.has(m.album.id)) {
      done.add(m.album.id);
      const id = m.album.id;
      out.push(...messages.filter((x) => x.album?.id === id).sort((a, b) => a.album!.index - b.album!.index));
    }
  }
  return out;
}

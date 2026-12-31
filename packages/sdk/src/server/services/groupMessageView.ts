/**
 * A group message as the browser sees it (createHumaGroupHandler, since 0.7.0). Like MessageView,
 * plus who wrote it: `author` for a line one of your users sent (from its `from` line, which is
 * taken off), `huma` for a huma's line. Service account ids never cross this line.
 *
 * Since 0.7.1, a group can also have people in it who write in HumaChat itself (the app was put in
 * a group a person made). Their lines are `role: 'user'` with `author` set from HumaChat's sender
 * name; `isYou` when their HumaChat user id is the viewer's id (an app whose users sign in with
 * their HumanikOS account). In a direct message the same line stays `system` (messageView.ts).
 */

import type { Message } from '../../types.js';
import { readAuthor } from './authorLine.js';
import { stripContext } from './contextLine.js';
import { albumsInOrder, toMessageView, type MessageView } from './messageView.js';

export interface GroupMessageView extends MessageView {
  /** One of your users wrote it: their name, and whether it is the user reading. Else null. */
  author: { name: string; isYou: boolean } | null;
  /** A huma wrote it: its id and name. Else null. */
  huma: { id: string; name: string } | null;
}

/** A page of lines. Only an album's first message names its writer, so the others take it from there. */
export function toGroupMessageViews(messages: Message[], viewerId: string): GroupMessageView[] {
  const views = albumsInOrder(messages).map((m) => toGroupMessageView(m, viewerId));
  const authors = new Map(views.filter((v) => v.author).map((v) => [v.id, v.author]));
  return views.map((v) => (v.author === null && v.huma === null && v.album ? { ...v, author: authors.get(v.album.id) ?? null } : v));
}

export function toGroupMessageView(message: Message, viewerId: string): GroupMessageView {
  const base = toMessageView(message);
  if (message.from === 'app') {
    const { author, rest } = readAuthor(message.content);
    return {
      ...base,
      content: stripContext(rest),
      author: author ? { name: author.name, isYou: author.userId === viewerId } : null,
      huma: null,
    };
  }
  const senderId = (message.raw as { senderId?: unknown } | null)?.senderId;
  if (message.from === 'human') {
    return {
      ...base,
      role: 'user',
      author: { name: message.senderName || 'Someone', isYou: typeof senderId === 'string' && senderId === viewerId },
      huma: null,
    };
  }
  return {
    ...base,
    author: null,
    huma: message.from === 'huma' && typeof senderId === 'string' ? { id: senderId, name: message.senderName } : null,
  };
}

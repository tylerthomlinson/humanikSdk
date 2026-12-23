/**
 * A group message as the browser sees it (createHumaGroupHandler, since 0.7.0). Like MessageView,
 * plus who wrote it: `author` for a line one of your users sent (from its `from` line, which is
 * taken off), `huma` for a huma's line. Service account ids never cross this line.
 */

import type { Message } from '../../types.js';
import { readAuthor } from './authorLine.js';
import { stripContext } from './contextLine.js';
import { toMessageView, type MessageView } from './messageView.js';

export interface GroupMessageView extends MessageView {
  /** One of your users wrote it: their name, and whether it is the user reading. Else null. */
  author: { name: string; isYou: boolean } | null;
  /** A huma wrote it: its id and name. Else null. */
  huma: { id: string; name: string } | null;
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
  return {
    ...base,
    author: null,
    huma: message.from === 'huma' && typeof senderId === 'string' ? { id: senderId, name: message.senderName } : null,
  };
}

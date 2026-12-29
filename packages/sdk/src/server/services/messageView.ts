/**
 * A message as the browser sees it (spec section 5.2). Sender ids and app and service account
 * fields never cross this line; the context prefix is stripped from the user's own lines.
 */

import type { Message, MessageAuthor, PassedOn, SystemLine } from '../../types.js';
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
  };
}

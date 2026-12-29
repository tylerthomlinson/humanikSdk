/**
 * Turns the API's message into the SDK's `Message`: `ai` → `huma`, the answered ids gathered
 * into `answers`, `stopped` read from the run, and nothing assumed about id length (a huma's
 * answer id is `run_<uuid>_<humaId>`, 77 characters).
 */

import type { Message, MessageAuthor, SystemLine } from '../../types.js';
import type { ApiMessage } from '../humachatApiShapes.js';

export function normaliseMessage(raw: ApiMessage): Message {
  const answers: string[] = [];
  const add = (id: unknown) => {
    if (typeof id === 'string' && id !== '' && !answers.includes(id)) answers.push(id);
  };
  add(raw.replyTo?.messageId);
  for (const id of raw.answersMessageIds ?? []) add(id);

  return {
    id: raw.id,
    threadId: raw.threadId ?? 'main',
    from: authorOf(raw.senderType),
    senderName: raw.senderName ?? '',
    content: raw.content ?? '',
    createdAt: raw.createdAt ?? '',
    answers,
    systemLine: systemLineOf(raw.systemLine),
    passedOn: raw.passedOn ? { from: raw.passedOn.from ?? '', delivered: raw.passedOn.notDelivered !== true } : null,
    stopped: raw.run?.status === 'stopped',
    raw,
  };
}

function authorOf(senderType: string): MessageAuthor {
  if (senderType === 'ai') return 'huma';
  if (senderType === 'app' || senderType === 'agent') return senderType;
  return 'human';
}

function systemLineOf(line: ApiMessage['systemLine']): SystemLine | null {
  if (!line || (line.kind !== 'run_not_started' && line.kind !== 'run_failed')) return null;
  return { kind: line.kind, code: typeof line.code === 'string' && line.code !== '' ? line.code : 'error' };
}

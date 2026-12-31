/**
 * Turns the API's message into the SDK's `Message`: `ai` → `huma`, the answered ids gathered
 * into `answers`, `stopped` read from the run, and nothing assumed about id length (a huma's
 * answer id is `run_<uuid>_<humaId>`, 77 characters).
 */

import type { Album, Attachment, Message, MessageAuthor, SystemLine } from '../../types.js';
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
    // A message sent with files went as a form, and a form turns every line break into \r\n. The
    // context and author lines are only recognised with \n.
    content: (raw.content ?? '').replace(/\r\n/g, '\n'),
    createdAt: raw.createdAt ?? '',
    answers,
    systemLine: systemLineOf(raw.systemLine),
    passedOn: raw.passedOn ? { from: raw.passedOn.from ?? '', delivered: raw.passedOn.notDelivered !== true } : null,
    stopped: raw.run?.status === 'stopped',
    attachment: attachmentOf(raw),
    album: albumOf(raw.album),
    raw,
  };
}

function authorOf(senderType: string): MessageAuthor {
  if (senderType === 'ai') return 'huma';
  if (senderType === 'app' || senderType === 'agent') return senderType;
  return 'human';
}

function attachmentOf(raw: ApiMessage): Attachment | null {
  const a = raw.attachment;
  if (!a?.url) return null;
  const mimeType = a.mimeType ?? 'application/octet-stream';
  return { url: a.url, fileName: a.fileName ?? 'file', mimeType, sizeBytes: a.sizeBytes ?? null, kind: kindOf(raw.attachmentKind ?? mimeType.split('/')[0]) };
}

function kindOf(kind: string | undefined): Attachment['kind'] {
  return kind === 'image' || kind === 'video' || kind === 'audio' ? kind : 'file';
}

function albumOf(album: ApiMessage['album']): Album | null {
  return album?.id ? { id: album.id, index: album.index ?? 0, size: album.size ?? 1 } : null;
}

function systemLineOf(line: ApiMessage['systemLine']): SystemLine | null {
  if (!line || (line.kind !== 'run_not_started' && line.kind !== 'run_failed')) return null;
  return { kind: line.kind, code: typeof line.code === 'string' && line.code !== '' ? line.code : 'error' };
}

/**
 * Files sent together, drawn as one line. HumaChat keeps an album as one message for each file,
 * sharing `album.id`, with the text on the first.
 */

import type { Attachment, HumaChatMessage } from '../../types.js';

export interface MessageLine {
  message: HumaChatMessage;
  files: Attachment[];
}

export function messageLines(messages: HumaChatMessage[]): MessageLine[] {
  const lines: MessageLine[] = [];
  const albums = new Map<string, MessageLine>();
  for (const message of messages) {
    const open = message.album ? albums.get(message.album.id) : undefined;
    if (open) {
      if (message.attachment) open.files.push(message.attachment);
      continue;
    }
    const line = { message, files: message.attachment ? [message.attachment] : [] };
    lines.push(line);
    if (message.album) albums.set(message.album.id, line);
  }
  return lines;
}

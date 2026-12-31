/**
 * The files of a message being sent, as the lines HumaChat will make of them: one line per file,
 * the text on the first. Each shows from the browser's own copy until the stored link arrives.
 */

import type { Album, Attachment } from '../types.js';

export interface LocalFileLine {
  attachment: Attachment | null;
  album: Album | null;
}

/** One entry for each file, or one empty entry for a message with none. `id`: the first line's id. */
export function localFileLines(files: File[], id: string): LocalFileLine[] {
  if (files.length === 0) return [{ attachment: null, album: null }];
  return files.map((f, index) => ({
    attachment: { url: objectUrl(f), fileName: f.name, mimeType: f.type || 'application/octet-stream', sizeBytes: f.size, kind: kindOf(f.type) },
    album: files.length > 1 ? { id, index, size: files.length } : null,
  }));
}

/** The browser keeps a file in memory for as long as its local link lives. */
export function releaseLocalFiles(lines: Array<{ attachment?: Attachment | null }>): void {
  for (const l of lines) if (l.attachment?.url.startsWith('blob:')) URL.revokeObjectURL(l.attachment.url);
}

/** The id of each line of a local message: the first keeps `id`. */
export const localLineId = (id: string, index: number): string => (index === 0 ? id : `${id}_${index}`);

function objectUrl(f: File): string {
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : '';
}

function kindOf(type: string): Attachment['kind'] {
  const top = type.split('/')[0];
  return top === 'image' || top === 'video' || top === 'audio' ? top : 'file';
}

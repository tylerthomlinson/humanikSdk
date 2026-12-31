/**
 * The form of a send that carries files (`POST /group-chats/:id/messages/attachment`): the text
 * fields, then each file under `files`. One file or twenty, the same field.
 */

import { HumanikError } from '../../errors/apiErrors.js';
import type { FileInput } from '../../types.js';

export function fileForm(fields: Record<string, string | undefined>, files: FileInput[]): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) if (value !== undefined) form.append(name, value);
  for (const file of files) {
    if (!file.name) throw new HumanikError('Every file needs a name.');
    form.append('files', blobOf(file), file.name);
  }
  return form;
}

/** A File from a form or an `<input>` as it is; `{ name, data, type }` as a Blob. */
function blobOf(file: FileInput): Blob {
  if (file instanceof Blob) return file;
  if (file.data instanceof Blob && !file.type) return file.data;
  return new Blob([file.data as BlobPart], { type: file.type ?? 'application/octet-stream' });
}

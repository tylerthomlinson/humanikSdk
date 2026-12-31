/**
 * The body of a send, for both handlers. JSON `{ text, page?, mentions? }`, or, when the handler's
 * `files` option is on, a form with the same fields (`page` and `mentions` as JSON text) and up to
 * `maxFiles` files under `files`.
 *
 * `files` is off by default: a file is read whole into this server's memory, so an app turns
 * uploads on knowingly, never by upgrading the package.
 */

import { failResponse } from './jsonResponses.js';
import { readJsonBody } from './jsonBody.js';

export interface FileLimits {
  /** Files in one message. Default and most: 20. */
  maxFiles: number;
  /** Bytes in one file. Default and most: 50 MB. */
  maxFileBytes: number;
  /** Bytes in one message's files together. Default and most: 100 MB. */
  maxTotalBytes: number;
}

const MB = 1024 * 1024;
/** HumaChat's own limits. A handler may set lower ones, never higher. */
const HUMACHAT_LIMITS: FileLimits = { maxFiles: 20, maxFileBytes: 50 * MB, maxTotalBytes: 100 * MB };
/** What the form's text fields and boundaries may add to the files. */
const FORM_OVERHEAD_BYTES = 2 * MB;

export interface SendBody {
  value: unknown;
  files: File[];
  error: Response | null;
}

/** The `files` option as limits; null when uploads are off. */
export function fileLimits(option: boolean | Partial<FileLimits> | undefined): FileLimits | null {
  if (!option) return null;
  const set = option === true ? {} : option;
  return {
    maxFiles: Math.min(set.maxFiles ?? HUMACHAT_LIMITS.maxFiles, HUMACHAT_LIMITS.maxFiles),
    maxFileBytes: Math.min(set.maxFileBytes ?? HUMACHAT_LIMITS.maxFileBytes, HUMACHAT_LIMITS.maxFileBytes),
    maxTotalBytes: Math.min(set.maxTotalBytes ?? HUMACHAT_LIMITS.maxTotalBytes, HUMACHAT_LIMITS.maxTotalBytes),
  };
}

export async function readSendBody(request: Request, limits: FileLimits | null): Promise<SendBody> {
  const type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data/i.test(type)) return { ...(await readJsonBody(request)), files: [] };

  const refuse = (status: number, code: string, message: string): SendBody => ({ value: null, files: [], error: failResponse(status, code, message) });
  if (!limits) return refuse(400, 'files_not_allowed', 'This chat does not take files.');
  const tooLarge = () => refuse(413, 'files_too_large', `Each file may be up to ${mb(limits.maxFileBytes)}, and ${mb(limits.maxTotalBytes)} together.`);
  // Before the form is read, so a declared oversize upload never fills this server's memory.
  if (Number(request.headers.get('content-length') ?? 0) > limits.maxTotalBytes + FORM_OVERHEAD_BYTES) return tooLarge();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse(400, 'invalid_request', 'The form could not be read.');
  }
  const files = form.getAll('files').filter((f): f is File => typeof f !== 'string');
  if (files.length > limits.maxFiles) return refuse(400, 'too_many_files', `A message can have up to ${limits.maxFiles} files.`);
  if (files.some((f) => f.size > limits.maxFileBytes) || files.reduce((sum, f) => sum + f.size, 0) > limits.maxTotalBytes) return tooLarge();
  if (files.some((f) => f.size === 0)) return refuse(400, 'invalid_request', 'A file is empty.');

  // A form turns every line break into \r\n: back to what the user typed.
  const text = form.get('text');
  const value: Record<string, unknown> = { text: typeof text === 'string' ? text.replace(/\r\n/g, '\n') : '' };
  for (const name of ['page', 'mentions']) {
    const raw = form.get(name);
    if (typeof raw !== 'string') continue;
    try {
      value[name] = JSON.parse(raw);
    } catch {
      return refuse(400, 'invalid_request', `${name} must be JSON.`);
    }
  }
  return { value, files, error: null };
}

const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

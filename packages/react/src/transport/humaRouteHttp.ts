/**
 * UP: browser → the developer's route handler (`@humanikio/sdk/server`), over HTTP at `api`.
 * One function per route in spec 5.2. Unwraps `{ success: true, data }` and turns
 * `{ success: false, error }` into a HumaRouteError with the stable code. No retries here: the
 * callers decide (a send is never retried; reads and stops may be).
 */

import { HumaRouteError, type HumaDraft, type HumaRouteOptions, type MessageView, type PageContext, type ThreadStatus, type ThreadView } from '../types.js';

export interface HumaRoutes {
  listThreads(signal?: AbortSignal): Promise<ThreadView[]>;
  createThread(title: string | undefined, signal?: AbortSignal): Promise<ThreadView>;
  /** `progress`: the huma's text so far; absent from a handler older than 0.4.0. */
  /** `workingOn` / `queued`: message ids, from @humanikio/sdk 0.6.0 on the server; absent from older handlers. */
  threadStatus(
    threadId: string,
    signal?: AbortSignal,
  ): Promise<{ status: ThreadStatus; archived: boolean; progress?: HumaDraft | null; workingOn?: string[]; queued?: string[] }>;
  renameThread(threadId: string, title: string, signal?: AbortSignal): Promise<ThreadView>;
  archiveThread(threadId: string, signal?: AbortSignal): Promise<{ id: string; archived: true }>;
  /** The newest page, or the one before `cursor`. */
  history(threadId: string, signal?: AbortSignal, cursor?: string): Promise<{ messages: MessageView[]; nextCursor: string | null }>;
  poll(threadId: string, after: string, wait: number, signal?: AbortSignal): Promise<{ messages: MessageView[]; timedOut: boolean }>;
  /** `messages`: the stored lines, one per file; only on a send with files. */
  send(
    threadId: string,
    text: string,
    page: PageContext | undefined,
    files?: File[],
  ): Promise<{ threadId: string; messageId: string; messages?: MessageView[] }>;
  stop(threadId: string, signal?: AbortSignal): Promise<{ stopped: boolean }>;
}

/** One call to a route handler: the envelope unwrapped, a failure as a HumaRouteError. */
export type RouteCall = <T>(method: string, path: string, body?: unknown, signal?: AbortSignal) => Promise<T>;

/** `options` is read on every call, so a new headers function takes effect at once. */
export function humaRouteHttp(options: () => HumaRouteOptions): HumaRoutes {
  const enc = encodeURIComponent;
  const call = routeCaller(options);
  return {
    listThreads: (signal) => call('GET', '/threads', undefined, signal),
    createThread: (title, signal) => call('POST', '/threads', title === undefined ? {} : { title }, signal),
    threadStatus: (id, signal) => call('GET', `/threads/${enc(id)}`, undefined, signal),
    renameThread: (id, title, signal) => call('PATCH', `/threads/${enc(id)}`, { title }, signal),
    archiveThread: (id, signal) => call('DELETE', `/threads/${enc(id)}`, undefined, signal),
    history: (id, signal, cursor) => call('GET', `/threads/${enc(id)}/messages${cursor ? `?cursor=${enc(cursor)}` : ''}`, undefined, signal),
    poll: (id, after, wait, signal) =>
      call('GET', `/threads/${enc(id)}/messages?after=${enc(after)}&wait=${wait}`, undefined, signal),
    send: (id, text, page, files) => call('POST', `/threads/${enc(id)}/messages`, sendBody({ text, ...(page ? { page } : {}) }, files)),
    stop: (id, signal) => call('POST', `/threads/${enc(id)}/stop`, undefined, signal),
  };
}

/** A send's body: JSON, or with files a form with the same fields (everything but `text` as JSON text). */
export function sendBody(fields: { text: string } & Record<string, unknown>, files: File[] = []): unknown {
  if (files.length === 0) return fields;
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, typeof value === 'string' ? value : JSON.stringify(value));
  for (const f of files) form.append('files', f, f.name);
  return form;
}

/** The shared fetch for every route handler of this package (chat, groups). */
export function routeCaller(options: () => HumaRouteOptions): RouteCall {
  return async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const o = options();
    const doFetch = o.fetch ?? globalThis.fetch;
    const extra = typeof o.headers === 'function' ? await o.headers() : (o.headers ?? {});
    const headers: Record<string, string> = { accept: 'application/json', ...extra };
    const form = body instanceof FormData;
    // A form's content type is set by fetch, with the boundary.
    if (body !== undefined && !form) headers['content-type'] = 'application/json';

    let res: Response;
    try {
      res = await doFetch(`${o.api.replace(/\/+$/, '')}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (isAbort(err, signal)) throw err;
      throw new HumaRouteError({ code: 'network_error', message: 'The chat server could not be reached.', status: 0 });
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch (err) {
      if (isAbort(err, signal)) throw err;
      json = undefined;
    }
    const env = json as { success?: unknown; data?: unknown; error?: unknown; message?: unknown; retryAfter?: unknown } | undefined;
    if (res.ok && env?.success === true) return env.data as T;
    if (env && env.success === false && typeof env.error === 'string') {
      throw new HumaRouteError({
        code: env.error,
        message: typeof env.message === 'string' ? env.message : env.error,
        status: res.status,
        retryAfter: typeof env.retryAfter === 'number' ? env.retryAfter : null,
      });
    }
    throw new HumaRouteError({
      code: 'invalid_response',
      message: `The chat route answered ${res.status} without the handler's JSON. Is \`api\` the handler's mount path?`,
      status: res.status,
    });
  };
}

/** True for the error a fetch throws when its signal fires. */
export function isAbort(err: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted === true || (err as { name?: unknown } | null)?.name === 'AbortError';
}

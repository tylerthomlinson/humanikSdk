/**
 * HTTP to the Humanik API (OUT: `{baseURL}{path}`). Adds the key and a request id, applies the
 * timeout and the caller's signal, unwraps the `{ success, ... }` envelope, turns failures into
 * typed errors, and retries per policy (spec section 4.5).
 */

import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  RateLimitError,
  apiErrorFromResponse,
  retryAfterSeconds,
  type APIError,
} from '../errors/apiErrors.js';
import type { ResolvedClientOptions } from '../config/clientOptions.js';

/**
 * `safe`: retry 429, 5xx, timeouts and dropped connections (reads, and calls safe to repeat).
 * `rateLimitOnly`: retry 429 only. For sends: a send that may have reached the API is never
 * repeated, because a second one adds a message and starts the huma again.
 */
export type RetryPolicy = 'safe' | 'rateLimitOnly';

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** A form to send in place of `body`. fetch sets its content type, with the boundary. */
  form?: FormData;
  retry: RetryPolicy;
  timeout?: number;
  signal?: AbortSignal;
  requestId?: string;
}

/** A successful body, with the request id that produced it. */
export type ApiResponse<T> = T & { _requestId: string };

export interface HttpTransportOptions
  extends Pick<ResolvedClientOptions, 'apiKey' | 'baseURL' | 'timeout' | 'maxRetries' | 'fetch' | 'defaultHeaders'> {
  /** First backoff delay in ms (doubles each try). Lowered in tests. */
  backoffBaseMs?: number;
}

const MAX_BACKOFF_MS = 8_000;
const MAX_RETRY_AFTER_MS = 60_000;

export class HumanikApiHttp {
  private readonly backoffBaseMs: number;

  constructor(private readonly opts: HttpTransportOptions) {
    this.backoffBaseMs = opts.backoffBaseMs ?? 500;
  }

  async request<T>(req: ApiRequest): Promise<ApiResponse<T>> {
    const requestId = req.requestId ?? newRequestId();
    const url = this.url(req.path, req.query);
    let attempt = 0;

    for (;;) {
      throwIfAborted(req.signal);
      let failure: APIError;
      try {
        return await this.once<T>(url, req, requestId);
      } catch (err) {
        if (!(err instanceof Error) || err instanceof APIUserAbortError) throw err;
        failure = err as APIError;
      }
      if (attempt >= this.opts.maxRetries || !shouldRetry(failure, req.retry)) throw failure;
      await sleep(this.delayMs(failure, attempt), req.signal);
      attempt += 1;
    }
  }

  private async once<T>(url: string, req: ApiRequest, requestId: string): Promise<ApiResponse<T>> {
    const timeoutMs = req.timeout ?? this.opts.timeout;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    req.signal?.addEventListener('abort', onAbort, { once: true });

    const headers: Record<string, string> = {
      ...this.opts.defaultHeaders,
      Authorization: `Bearer ${this.opts.apiKey}`,
      Accept: 'application/json',
      'X-Request-ID': requestId,
    };
    if (req.body !== undefined) headers['Content-Type'] = 'application/json';

    try {
      let res: Response;
      try {
        res = await this.opts.fetch(url, {
          method: req.method,
          headers,
          body: req.form ?? (req.body === undefined ? undefined : JSON.stringify(req.body)),
          signal: controller.signal,
        });
      } catch {
        if (req.signal?.aborted) throw new APIUserAbortError();
        if (timedOut) {
          throw new APIConnectionTimeoutError({ status: undefined, message: `Request timed out after ${timeoutMs} ms.`, requestId });
        }
        throw new APIConnectionError({ status: undefined, message: 'Could not reach the Humanik API.', requestId });
      }

      const body = await readJson(res);
      const envelopeFailed = (body as { success?: unknown } | null)?.success === false;
      if (res.ok && !envelopeFailed) {
        return { ...(body as T), _requestId: res.headers.get('x-request-id') ?? requestId };
      }

      const b = (body ?? {}) as { error?: unknown; message?: unknown };
      const errorText = typeof b.error === 'string' ? b.error : undefined;
      const detail = typeof b.message === 'string' ? b.message : undefined;
      throw apiErrorFromResponse({
        status: res.status,
        error: errorText,
        message: `${res.status} ${[errorText, detail].filter(Boolean).join(': ') || res.statusText || 'Request failed'}`,
        requestId: res.headers.get('x-request-id') ?? requestId,
        body,
        headers: res.headers,
      });
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onAbort);
    }
  }

  private url(path: string, query: ApiRequest['query']): string {
    const u = new URL(this.opts.baseURL + path);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined) u.searchParams.set(k, String(v));
    }
    return u.toString();
  }

  private delayMs(err: APIError, attempt: number): number {
    if (err instanceof RateLimitError || err.status === 503) {
      const s = retryAfterSeconds(err.headers, err.body);
      if (s !== undefined) return Math.min(s * 1000, MAX_RETRY_AFTER_MS);
    }
    const base = Math.min(this.backoffBaseMs * 2 ** attempt, MAX_BACKOFF_MS);
    return base * (0.75 + Math.random() * 0.5);
  }
}

function shouldRetry(err: APIError, policy: RetryPolicy): boolean {
  if (err.status === 429) return true;
  if (policy === 'rateLimitOnly') return false;
  if (err instanceof APIConnectionError) return true;
  return err.status === 500 || err.status === 502 || err.status === 503 || err.status === 504;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 200) };
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new APIUserAbortError();
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new APIUserAbortError());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new APIUserAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function newRequestId(): string {
  return globalThis.crypto.randomUUID();
}

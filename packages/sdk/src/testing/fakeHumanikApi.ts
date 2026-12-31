/**
 * A scripted stand-in for the Humanik API, for unit and contract tests. Not published
 * (package.json `files` leaves out `src/testing`).
 */

import { HumachatResource } from '../humachat/humachatResource.js';
import { NamespacesResource } from '../namespaces/namespacesResource.js';
import { HumanikApiHttp } from '../transport/humanikApiHttp.js';

export interface RecordedCall {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: any;
  /** The form of a send with files. */
  form?: FormData;
}

export interface FakeReply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** Throw instead of answering, as a dropped connection does. */
  networkError?: boolean;
}

type Handler = (call: RecordedCall) => FakeReply | Promise<FakeReply>;

export class FakeHumanikApi {
  readonly calls: RecordedCall[] = [];
  private readonly replies: Handler[] = [];

  /** Answers the next request. Replies are used in order; the last one repeats. */
  reply(r: FakeReply | Handler): this {
    this.replies.push(typeof r === 'function' ? r : () => r);
    return this;
  }

  readonly fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const call: RecordedCall = {
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      ...(init?.body instanceof FormData ? { form: init.body } : {}),
    };
    this.calls.push(call);
    const handler = this.replies[Math.min(this.calls.length - 1, this.replies.length - 1)];
    if (!handler) throw new Error(`FakeHumanikApi: no reply scripted for ${call.method} ${call.url}`);
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const r = await handler(call);
    if (r.networkError) throw new TypeError('fetch failed');
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
    });
  }) as typeof fetch;

  http(overrides: Partial<ConstructorParameters<typeof HumanikApiHttp>[0]> = {}): HumanikApiHttp {
    return new HumanikApiHttp({
      apiKey: 'hsk_test.hss_secret',
      baseURL: 'https://api.test/api/v1',
      timeout: 5_000,
      maxRetries: 2,
      fetch: this.fetch,
      defaultHeaders: {},
      backoffBaseMs: 1,
      ...overrides,
    });
  }

  humachat(overrides: Partial<ConstructorParameters<typeof HumanikApiHttp>[0]> = {}): HumachatResource {
    return new HumachatResource(this.http(overrides), 'ws_1', 5_000);
  }

  namespaces(overrides: Partial<ConstructorParameters<typeof HumanikApiHttp>[0]> = {}): NamespacesResource {
    return new NamespacesResource(this.http(overrides), 'ws_1');
  }
}

export const ok = (body: Record<string, unknown>, status = 200): FakeReply => ({ status, body: { success: true, ...body } });
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>): FakeReply => ({
  status,
  body: { success: false, error, ...extra },
  headers,
});

export const HUMA_ID = '3667be9f-fc84-474c-b6a0-da13d84a7a23';
/** A huma's answer id has this shape: 77 characters. */
export const answerId = (n: number) => `run_${String(n).padStart(8, '0')}-0000-4000-8000-000000000000_${HUMA_ID}`;

export function apiMessage(p: Partial<Record<string, unknown>> & { id: string }): Record<string, unknown> {
  return {
    senderId: HUMA_ID,
    senderType: 'ai',
    senderName: 'StepBot',
    content: '',
    threadId: 'T1',
    createdAt: '2026-12-11T10:00:00.000Z',
    ...p,
  };
}

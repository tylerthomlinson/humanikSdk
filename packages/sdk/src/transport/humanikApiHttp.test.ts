import { describe, expect, it } from 'vitest';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  AuthenticationError,
  InternalServerError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
} from '../errors/apiErrors.js';
import { FakeHumanikApi, fail, ok } from '../testing/fakeHumanikApi.js';

describe('HumanikApiHttp', () => {
  it('sends the key, a request id and the query, and returns the body with the request id', async () => {
    const api = new FakeHumanikApi().reply(ok({ things: [1] }));
    const res = await api.http().request<{ things: number[] }>({
      method: 'GET',
      path: '/x',
      query: { workspaceId: 'ws_1', skip: undefined },
      retry: 'safe',
      requestId: 'req-1',
    });
    expect(res.things).toEqual([1]);
    expect(res._requestId).toBe('req-1');
    const call = api.calls[0]!;
    expect(call.url.toString()).toBe('https://api.test/api/v1/x?workspaceId=ws_1');
    expect(call.headers.Authorization).toBe('Bearer hsk_test.hss_secret');
    expect(call.headers['X-Request-ID']).toBe('req-1');
  });

  it('treats success:false with a 200 as a failure', async () => {
    const api = new FakeHumanikApi().reply({ status: 200, body: { success: false, error: 'nope' } });
    await expect(api.http().request({ method: 'GET', path: '/x', retry: 'safe' })).rejects.toThrow(/nope/);
  });

  it('maps statuses to error classes with their fields', async () => {
    const api = new FakeHumanikApi()
      .reply(fail(403, 'Forbidden', { action: 'huma:use', resource: 'workspace/ws_1/huma/h' }))
      .reply(fail(402, 'Payment', { code: 'insufficient_balance' }))
      .reply(fail(401, 'Unauthorized'));
    const http = api.http({ maxRetries: 0 });
    const denied = await http.request({ method: 'GET', path: '/a', retry: 'safe' }).catch((e) => e);
    expect(denied).toBeInstanceOf(PermissionDeniedError);
    expect(denied.action).toBe('huma:use');
    expect(denied.resource).toBe('workspace/ws_1/huma/h');
    const pay = await http.request({ method: 'GET', path: '/b', retry: 'safe' }).catch((e) => e);
    expect(pay).toBeInstanceOf(PaymentRequiredError);
    expect(pay.code).toBe('insufficient_balance');
    await expect(http.request({ method: 'GET', path: '/c', retry: 'safe' })).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('never puts the key in an error', async () => {
    const api = new FakeHumanikApi().reply(fail(401, 'Unauthorized'));
    const err = await api.http({ maxRetries: 0 }).request({ method: 'GET', path: '/x', retry: 'safe' }).catch((e) => e);
    expect(JSON.stringify({ m: err.message, s: String(err), b: err.body })).not.toContain('hss_secret');
  });

  it('retries 5xx and dropped connections for safe calls, keeping the same request id', async () => {
    const api = new FakeHumanikApi().reply(fail(502, 'Bad gateway')).reply({ networkError: true }).reply(ok({ done: true }));
    const res = await api.http().request<{ done: boolean }>({ method: 'GET', path: '/x', retry: 'safe' });
    expect(res.done).toBe(true);
    expect(api.calls).toHaveLength(3);
    expect(new Set(api.calls.map((c) => c.headers['X-Request-ID'])).size).toBe(1);
  });

  it('gives up after maxRetries', async () => {
    const api = new FakeHumanikApi().reply(fail(500, 'boom'));
    await expect(api.http({ maxRetries: 2 }).request({ method: 'GET', path: '/x', retry: 'safe' })).rejects.toBeInstanceOf(
      InternalServerError,
    );
    expect(api.calls).toHaveLength(3);
  });

  it('rateLimitOnly: never retries a 5xx or a dropped connection', async () => {
    const api = new FakeHumanikApi().reply(fail(500, 'boom'));
    await expect(api.http().request({ method: 'POST', path: '/send', body: {}, retry: 'rateLimitOnly' })).rejects.toBeInstanceOf(
      InternalServerError,
    );
    expect(api.calls).toHaveLength(1);

    const api2 = new FakeHumanikApi().reply({ networkError: true });
    await expect(api2.http().request({ method: 'POST', path: '/send', body: {}, retry: 'rateLimitOnly' })).rejects.toBeInstanceOf(
      APIConnectionError,
    );
    expect(api2.calls).toHaveLength(1);
  });

  it('rateLimitOnly: retries a 429 after Retry-After', async () => {
    const api = new FakeHumanikApi().reply(fail(429, 'Rate limit exceeded', { retryAfter: 0 }, { 'retry-after': '0' })).reply(ok({ sent: true }));
    const res = await api.http().request<{ sent: boolean }>({ method: 'POST', path: '/send', body: {}, retry: 'rateLimitOnly' });
    expect(res.sent).toBe(true);
    expect(api.calls).toHaveLength(2);
  });

  it('exposes retryAfter on a RateLimitError', async () => {
    const api = new FakeHumanikApi().reply(fail(429, 'Rate limit exceeded', { retryAfter: 12 }));
    const err = await api.http({ maxRetries: 0 }).request({ method: 'GET', path: '/x', retry: 'safe' }).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfter).toBe(12);
  });

  it('times out with APIConnectionTimeoutError', async () => {
    const api = new FakeHumanikApi();
    const slowFetch: typeof fetch = (input, init) =>
      new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const err = await api
      .http({ fetch: slowFetch, maxRetries: 0 })
      .request({ method: 'GET', path: '/x', retry: 'safe', timeout: 20 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(APIConnectionTimeoutError);
  });

  it('throws APIUserAbortError when the caller aborts', async () => {
    const controller = new AbortController();
    const hangingFetch: typeof fetch = (input, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const api = new FakeHumanikApi();
    const p = api.http({ fetch: hangingFetch }).request({ method: 'GET', path: '/x', retry: 'safe', signal: controller.signal });
    controller.abort();
    await expect(p).rejects.toBeInstanceOf(APIUserAbortError);
  });
});

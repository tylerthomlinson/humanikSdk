/**
 * The route handler, end to end against the fake API (spec sections 5.2 and 8): every route,
 * every error code, the limits, the context line, and the two adapters.
 */

import { describe, expect, it, vi } from 'vitest';
import { Humanik } from '../humanikClient.js';
import { FakeHumanikApi, HUMA_ID, apiMessage, fail, ok } from '../testing/fakeHumanikApi.js';
import { createHumaChatHandler, type HumaChatHandlerOptions } from './humaChatHandler.js';
import { memoryOwnership } from './store/memoryOwnership.js';
import { toNextRoute } from './adapters/next.js';
import { toExpressRouter } from './adapters/express.js';
import { applyContext, stripContext } from './services/contextLine.js';

const BASE = 'https://app.test/api/huma';
const dmReply = () => ok({ groupChat: { id: 'pm_x' } }, 201);
const thread = (p: Record<string, unknown> = {}) => ({
  id: 'T1',
  name: 'Customer 1',
  archived: false,
  createdAt: '2026-12-14T09:00:00.000Z',
  lastMessageAt: null,
  ...p,
});
const threadOk = (p: Record<string, unknown> = {}) => ok({ thread: thread(p) }, 200);
const sent = (id: string, content = 'Q') => ok({ message: apiMessage({ id, senderType: 'app', senderName: 'App', content }) }, 201);

const workingThread = () => thread({ activity: { [HUMA_ID]: { messageId: 'm1' } } });

interface CallResult {
  status: number;
  json: any;
}

function setup(opts: Partial<HumaChatHandlerOptions> = {}) {
  const api = new FakeHumanikApi().reply(dmReply());
  const client = new Humanik({ apiKey: 'hsk_test.hss_test', workspaceId: 'ws_1', fetch: api.fetch, timeout: 5_000, maxRetries: 0 });
  const ownership = memoryOwnership();
  const handler = createHumaChatHandler({
    humaId: HUMA_ID,
    client,
    auth: async () => 'user_1',
    ownership,
    ...opts,
  });

  const call = async (method: string, path: string, body?: unknown, init?: RequestInit): Promise<CallResult> => {
    const res = await handler.handle(
      new Request(`${BASE}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body),
        ...init,
      }),
    );
    return { status: res.status, json: (await res.json()) as any };
  };

  return { api, ownership, handler, call };
}

async function seed(ownership: ReturnType<typeof memoryOwnership>, id = 'T1') {
  await ownership.add('user_1', { id, title: 'Customer 1', createdAt: '2026-12-14T09:00:00.000Z' });
}

describe('configuration and auth', () => {
  it('answers 503 not_configured when the key is missing', async () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
    const savedKey = env.HUMANIK_API_KEY;
    const savedWs = env.HUMANIK_WORKSPACE_ID;
    delete env.HUMANIK_API_KEY;
    delete env.HUMANIK_WORKSPACE_ID;
    try {
      const handler = createHumaChatHandler({ humaId: HUMA_ID, auth: async () => 'user_1', ownership: memoryOwnership() });
      const res = await handler.handle(new Request(`${BASE}/threads`));
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ success: false, error: 'not_configured' });
    } finally {
      if (savedKey === undefined) delete env.HUMANIK_API_KEY;
      else env.HUMANIK_API_KEY = savedKey;
      if (savedWs === undefined) delete env.HUMANIK_WORKSPACE_ID;
      else env.HUMANIK_WORKSPACE_ID = savedWs;
    }
  });

  it('answers 503 not_configured when the huma id is missing', async () => {
    const client = new Humanik({
      apiKey: 'hsk_test.hss_test',
      workspaceId: 'ws_1',
      fetch: () => {
        throw new Error('unused');
      },
    });
    const handler = createHumaChatHandler({ humaId: '   ', client, auth: async () => 'user_1', ownership: memoryOwnership() });
    const res = await handler.handle(new Request(`${BASE}/threads`));
    expect(res.status).toBe(503);
    expect((await res.json() as any).error).toBe('not_configured');
  });

  it('answers 401 unauthorized when auth returns null, without calling the platform', async () => {
    const { call, api } = setup({ auth: async () => null });
    const r = await call('GET', '/threads');
    expect(r.status).toBe(401);
    expect(r.json).toMatchObject({ success: false, error: 'unauthorized' });
    expect(api.calls).toHaveLength(0);
  });
});

describe('routing and ownership', () => {
  it('answers 404 not_found for a path that is no route', async () => {
    const { call } = setup();
    expect((await call('GET', '/bogus')).status).toBe(404);
    expect((await call('PUT', '/threads')).status).toBe(404);
    expect((await call('GET', '/threads/T1/messages/extra')).status).toBe(404);
  });

  it('never calls the platform for a thread the user does not own', async () => {
    const { call, api } = setup();
    const r = await call('GET', '/threads/T9');
    expect(r.status).toBe(404);
    expect(r.json.error).toBe('not_found');
    expect(api.calls).toHaveLength(0);
  });

  it('never calls the platform for main', async () => {
    const { call, api } = setup();
    expect((await call('GET', '/threads/main')).status).toBe(404);
    expect(api.calls).toHaveLength(0);
  });

  it('still resolves the subpath when the mount path carries it', async () => {
    const { ownership, handler } = setup();
    await seed(ownership);
    const res = await handler.handle(new Request('https://app.test/some/deep/mount/threads'));
    expect(res.status).toBe(200);
  });
});

describe('threads', () => {
  it('lists the user\'s threads newest activity first, with each one\'s live status from one HumaChat list', async () => {
    const { call, ownership, api } = setup();
    await ownership.add('user_1', { id: 'T1', title: 'Older', createdAt: '2026-12-01T00:00:00Z' });
    await ownership.add('user_1', { id: 'T2', title: 'Newer', createdAt: '2026-12-02T00:00:00Z' });
    await ownership.touch('user_1', 'T1', '2026-12-10T00:00:00Z');
    // T1 has the huma working (someone else's work counts too); T2 is idle; T9 is not this user's.
    api.reply(ok({ threads: [
      thread({ id: 'T1', activity: { [HUMA_ID]: { messageId: 'mX' } } }),
      thread({ id: 'T2' }),
      thread({ id: 'T9', activity: { [HUMA_ID]: { messageId: 'mY' } } }),
    ] }));

    const r = await call('GET', '/threads');
    expect(r.status).toBe(200);
    expect(r.json.data).toEqual([
      { id: 'T1', title: 'Older', createdAt: '2026-12-01T00:00:00Z', lastMessageAt: '2026-12-10T00:00:00Z', status: 'working' },
      { id: 'T2', title: 'Newer', createdAt: '2026-12-02T00:00:00Z', lastMessageAt: '2026-12-02T00:00:00Z', status: 'idle' },
    ]);
  });

  it('makes no HumaChat call for an empty list', async () => {
    const { call, api } = setup();
    expect((await call('GET', '/threads')).json.data).toEqual([]);
    expect(api.calls).toHaveLength(0);
  });

  it('still lists the threads, all idle, when the live status cannot be read', async () => {
    const { call, ownership, api } = setup();
    await ownership.add('user_1', { id: 'T1', title: 'Only', createdAt: '2026-12-01T00:00:00Z' });
    api.reply(fail(500, 'internal_error'));
    const r = await call('GET', '/threads');
    expect(r.status).toBe(200);
    expect(r.json.data.map((t: any) => t.status)).toEqual(['idle']);
  });

  it('creates a thread and records the ownership', async () => {
    const { call, ownership, api } = setup();
    api.reply(threadOk());

    const r = await call('POST', '/threads', { title: 'Customer 88120' });
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ id: 'T1', title: 'Customer 88120', lastMessageAt: null, status: 'idle' });
    expect(api.calls[1]!.body).toEqual({ name: 'Customer 88120' });
    expect(api.calls[1]!.url.searchParams.get('workspaceId')).toBe('ws_1');
    expect(await ownership.owns('user_1', 'T1')).toBe(true);
    expect((await ownership.list('user_1'))[0]).toMatchObject({ id: 'T1', title: 'Customer 88120' });
  });

  it('names a thread without a title "New thread"', async () => {
    const { call, api } = setup();
    api.reply(threadOk());
    const r = await call('POST', '/threads', {});
    expect(r.status).toBe(201);
    expect(api.calls[1]!.body).toEqual({ name: 'New thread' });
    expect(api.calls[1]!.url.searchParams.get('workspaceId')).toBe('ws_1');
  });

  it('refuses a malformed body', async () => {
    const { call, api } = setup();
    expect((await call('POST', '/threads', '{not json')).json.error).toBe('invalid_request');
    expect((await call('POST', '/threads', '["array"]')).json.error).toBe('invalid_request');
    expect(api.calls).toHaveLength(0);
  });

  it('reports the live status', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk(workingThread()));

    const r = await call('GET', '/threads/T1');
    expect(r.json.data).toEqual({ status: 'working', archived: false, progress: null, workingOn: ['m1'], queued: [] });
  });

  it('passes the huma\'s text so far through as progress', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    const progress = { text: 'Checking the cron.\n\nThe hub is down.', updatedAt: '2026-12-20T19:20:00.000Z' };
    api.reply(threadOk(thread({ activity: { [HUMA_ID]: { messageId: 'm1', progress } } })));

    const r = await call('GET', '/threads/T1');
    expect(r.json.data).toEqual({ status: 'working', archived: false, progress, workingOn: ['m1'], queued: [] });
  });

  it('renames the thread in HumaChat and in the user\'s list', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk({ name: 'Renamed' }));

    const r = await call('PATCH', '/threads/T1', { title: 'Renamed' });
    expect(r.status).toBe(200);
    expect(r.json.data.title).toBe('Renamed');
    expect(api.calls[1]!.body).toEqual({ workspaceId: 'ws_1', name: 'Renamed' });
    expect((await ownership.list('user_1'))[0]!.title).toBe('Renamed');
  });

  it('requires a title on rename', async () => {
    const { call, ownership } = setup();
    await seed(ownership);
    expect((await call('PATCH', '/threads/T1', {})).json.error).toBe('invalid_request');
    expect((await call('PATCH', '/threads/T1', { title: '   ' })).json.error).toBe('invalid_request');
  });

  it('archives on delete and drops the thread from the user', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk({ archived: true }));

    const r = await call('DELETE', '/threads/T1');
    expect(r.status).toBe(200);
    expect(r.json.data).toEqual({ id: 'T1', archived: true });
    expect(api.calls[1]!.body).toEqual({ workspaceId: 'ws_1', archived: true });
    expect(await ownership.owns('user_1', 'T1')).toBe(false);
  });
});

describe('messages', () => {
  it('returns history oldest first and strips the context from the user line', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(
      ok({
        messages: [
          apiMessage({ id: 'm2', senderType: 'ai', content: 'It ships today.', createdAt: '2026-12-14T10:01:00Z' }),
          apiMessage({
            id: 'm1',
            senderType: 'app',
            senderName: 'App',
            content: '[humanik-context]\n[page: /cart]\n[/humanik-context]\n\nWhere is my order?',
            createdAt: '2026-12-14T10:00:00Z',
          }),
        ],
        nextCursor: null,
      }),
    );

    const r = await call('GET', '/threads/T1/messages');
    expect(r.status).toBe(200);
    const views = r.json.data.messages;
    expect(views.map((v: any) => v.id)).toEqual(['m1', 'm2']);
    expect(views[0]).toMatchObject({ role: 'user', content: 'Where is my order?', systemLine: null, stopped: false });
    expect(views[1]).toMatchObject({ role: 'assistant', content: 'It ships today.' });
    expect(r.json.data.nextCursor).toBeNull();
  });

  it('long-polls with the wait capped by maxWait', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(ok({ messages: [], timedOut: true }));

    const r = await call('GET', '/threads/T1/messages?after=m1&wait=99');
    const q = api.calls[1]!.url.searchParams;
    expect([q.get('threadId'), q.get('after'), q.get('wait')]).toEqual(['T1', 'm1', '25']);
    expect(r.json.data).toEqual({ messages: [], timedOut: true });
  });

  it('honours a smaller maxWait option', async () => {
    const { call, ownership, api } = setup({ maxWait: 10 });
    await seed(ownership);
    api.reply(ok({ messages: [], timedOut: true }));
    await call('GET', '/threads/T1/messages?after=m1&wait=50');
    expect(api.calls[1]!.url.searchParams.get('wait')).toBe('10');
  });

  it('rejects a missing after and a bad wait', async () => {
    const { call, ownership } = setup();
    await seed(ownership);
    expect((await call('GET', '/threads/T1/messages?wait=10')).json.error).toBe('invalid_request');
    expect((await call('GET', '/threads/T1/messages?after=m1&wait=soon')).json.error).toBe('invalid_request');
  });

  it('records a polled line as the thread\'s activity', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(ok({ messages: [apiMessage({ id: 'm9', createdAt: '2026-12-14T12:00:00Z' })], timedOut: false }));

    await call('GET', '/threads/T1/messages?after=m1');
    expect((await ownership.list('user_1'))[0]!.lastSentAt).toBe('2026-12-14T12:00:00Z');
  });
});

describe('send', () => {
  it('sends with the context prefix and answers 202', async () => {
    const { call, ownership, api } = setup({ context: (req, body: any) => `[page: ${body.page?.path ?? '/'}]` });
    await seed(ownership);
    api.reply(threadOk());
    api.reply(sent('m1'));

    const r = await call('POST', '/threads/T1/messages', { text: 'Where is my order?', page: { path: '/cart' } });
    expect(r.status).toBe(202);
    expect(r.json.data).toEqual({ threadId: 'T1', messageId: 'm1' });
    const send = api.calls.at(-1)!;
    expect(send.body).toEqual({
      workspaceId: 'ws_1',
      threadId: 'T1',
      content: '[humanik-context]\n[page: /cart]\n[/humanik-context]\n\nWhere is my order?',
    });
    expect((await ownership.list('user_1'))[0]!.lastSentAt).toBeTruthy();
  });

  it('sends plain text when there is no context', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk());
    api.reply(sent('m1'));
    await call('POST', '/threads/T1/messages', { text: 'Hi' });
    expect(api.calls.at(-1)!.body).toEqual({ workspaceId: 'ws_1', threadId: 'T1', content: 'Hi' });
  });

  it('makes a thread named from the first line when :id is new', async () => {
    const { call, ownership, api } = setup();
    api.reply(threadOk({ id: 'T9', name: 'Order 88120 update please' }));
    api.reply(sent('m1'));

    const r = await call('POST', '/threads/new/messages', { text: 'Order 88120 update please\nand another line' });
    expect(r.status).toBe(202);
    expect(r.json.data).toEqual({ threadId: 'T9', messageId: 'm1' });
    expect(api.calls[1]!.body).toEqual({ name: 'Order 88120 update please' });
    expect(api.calls[1]!.url.searchParams.get('workspaceId')).toBe('ws_1');
    expect(await ownership.owns('user_1', 'T9')).toBe(true);
    expect((await ownership.list('user_1'))[0]).toMatchObject({ id: 'T9', title: 'Order 88120 update please' });
  });

  it('caps the new thread name at 60 characters', async () => {
    const { call, api } = setup();
    api.reply(threadOk({ id: 'T9' }));
    api.reply(sent('m1'));
    await call('POST', '/threads/new/messages', { text: 'a'.repeat(80) });
    expect(api.calls[1]!.body).toEqual({ name: 'a'.repeat(60) });
  });

  it('refuses blank or missing text', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    expect((await call('POST', '/threads/T1/messages', { text: '   ' })).json.error).toBe('invalid_request');
    expect((await call('POST', '/threads/T1/messages', {})).json.error).toBe('invalid_request');
    expect(api.calls).toHaveLength(0);
  });

  it('refuses a message over maxChars with message_too_long', async () => {
    const { call, ownership, api } = setup({ limits: { maxChars: 10 } });
    await seed(ownership);
    const r = await call('POST', '/threads/T1/messages', { text: '12345678901' });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('message_too_long');
    expect(api.calls).toHaveLength(0);
  });

  it('refuses a busy thread when whenBusy is refuse', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk(workingThread()));

    const r = await call('POST', '/threads/T1/messages', { text: 'Q' });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('run_in_progress');
    // dm open + the busy read, nothing sent
    expect(api.calls.map((c) => c.url.pathname)).toEqual(
      expect.arrayContaining(['/api/v1/group-chats/pm', '/api/v1/group-chats/pm_x/threads/T1']),
    );
    expect(api.calls.find((c) => c.url.pathname.endsWith('/messages'))).toBeUndefined();
  });

  it('still queues a busy thread when whenBusy is queue', async () => {
    const { call, ownership, api } = setup({ whenBusy: 'queue' });
    await seed(ownership);
    api.reply(threadOk(workingThread()));
    api.reply(sent('m1'));
    const r = await call('POST', '/threads/T1/messages', { text: 'Q' });
    expect(r.status).toBe(202);
    expect(api.calls.at(-1)!.body).toMatchObject({ content: 'Q' });
  });

  it('refuses an archived thread', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(threadOk({ archived: true }));

    const r = await call('POST', '/threads/T1/messages', { text: 'Q' });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('thread_archived');
    expect(api.calls.find((c) => c.url.pathname.endsWith('/messages'))).toBeUndefined();
  });

  it('answers 429 rate_limited with retryAfter after the per-minute cap', async () => {
    const { call, ownership, api } = setup({ limits: { perMinute: 2, perDay: 100 } });
    await seed(ownership);
    api.reply(threadOk()).reply(sent('m1')).reply(threadOk()).reply(sent('m2'));

    expect((await call('POST', '/threads/T1/messages', { text: 'a' })).status).toBe(202);
    expect((await call('POST', '/threads/T1/messages', { text: 'b' })).status).toBe(202);
    const callsBefore = api.calls.length;
    const r = await call('POST', '/threads/T1/messages', { text: 'c' });
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('rate_limited');
    expect(typeof r.json.retryAfter).toBe('number');
    expect(r.json.retryAfter).toBeGreaterThanOrEqual(1);
    expect(api.calls).toHaveLength(callsBefore);
  });

  it('answers 429 daily_cap after the daily cap', async () => {
    const { call, ownership, api } = setup({ limits: { perMinute: 100, perDay: 2 } });
    await seed(ownership);
    api.reply(threadOk()).reply(sent('m1')).reply(threadOk()).reply(sent('m2'));

    expect((await call('POST', '/threads/T1/messages', { text: 'a' })).status).toBe(202);
    expect((await call('POST', '/threads/T1/messages', { text: 'b' })).status).toBe(202);
    const r = await call('POST', '/threads/T1/messages', { text: 'c' });
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('daily_cap');
    expect(r.json.retryAfter).toBeGreaterThanOrEqual(1);
  });
});

describe('stop', () => {
  it('stops the answer', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(ok({ runId: 'run_1', cancelled: true }));

    const r = await call('POST', '/threads/T1/stop');
    expect(r.status).toBe(200);
    expect(r.json.data).toEqual({ stopped: true });
    expect(api.calls.at(-1)!.url.pathname.endsWith('/threads/T1/cancel')).toBe(true);
  });

  it('reports nothing running when the API says so', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(fail(400, 'Nothing running'));

    const r = await call('POST', '/threads/T1/stop');
    expect(r.json.data).toEqual({ stopped: false });
  });

  it('answers 409 run_not_started when the answer has still not started after the retries', async () => {
    vi.useFakeTimers();
    try {
      const { call, ownership, api } = setup();
      await seed(ownership);
      api.reply(fail(409, 'Run has not started yet'));

      const pending = call('POST', '/threads/T1/stop');
      await vi.advanceTimersByTimeAsync(6_000);
      const r = await pending;
      expect(r.status).toBe(409);
      expect(r.json).toMatchObject({ success: false, error: 'run_not_started' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('errors from HumaChat and the developer', () => {
  it('maps a HumaChat 5xx to 502 huma_unavailable and reports it to onError', async () => {
    const errors: unknown[] = [];
    const { call, ownership, api } = setup({ onError: (err) => errors.push(err) });
    await seed(ownership);
    api.reply(fail(500, 'The API is on fire: hsk_supersecret.hss_secret'));

    const r = await call('GET', '/threads/T1');
    expect(r.status).toBe(502);
    expect(r.json).toMatchObject({ success: false, error: 'huma_unavailable' });
    expect(r.json.message).not.toContain('hsk_');
    expect(errors).toHaveLength(1);
  });

  it('maps a HumaChat 404 to 404 not_found', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(fail(404, 'No such thread'));
    const r = await call('GET', '/threads/T1');
    expect(r.status).toBe(404);
    expect(r.json.error).toBe('not_found');
  });

  it('maps a HumaChat 429 to 429 rate_limited with the API retry-after', async () => {
    const { call, ownership, api } = setup();
    await seed(ownership);
    api.reply(fail(429, 'Slow down', {}, { 'retry-after': '17' }));
    const r = await call('GET', '/threads/T1');
    expect(r.status).toBe(429);
    expect(r.json).toMatchObject({ error: 'rate_limited', retryAfter: 17 });
  });

  it('answers 400 invalid_request when the client aborted', async () => {
    const { call, ownership } = setup();
    await seed(ownership);
    const controller = new AbortController();
    controller.abort();
    const r = await call('GET', '/threads/T1', undefined, { signal: controller.signal });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('invalid_request');
  });

  it('answers 500 internal_error when auth throws', async () => {
    const errors: unknown[] = [];
    const { call } = setup({
      auth: () => {
        throw new Error('session store down');
      },
      onError: (err) => errors.push(err),
    });
    const r = await call('GET', '/threads');
    expect(r.status).toBe(500);
    expect(r.json.error).toBe('internal_error');
    expect(errors).toHaveLength(1);
  });

  it('answers 500 internal_error when the ownership store throws', async () => {
    const ownership = memoryOwnership();
    const { call } = setup({
      ownership: { ...ownership, owns: async () => {
        throw new Error('db down');
      } },
    });
    const r = await call('GET', '/threads/T1');
    expect(r.status).toBe(500);
    expect(r.json.error).toBe('internal_error');
  });
});

describe('the context line', () => {
  it('applies and strips a prefix in a round trip', () => {
    const sent = applyContext('Where is my order?', '[page: /cart]');
    expect(sent).toBe('[humanik-context]\n[page: /cart]\n[/humanik-context]\n\nWhere is my order?');
    expect(stripContext(sent)).toBe('Where is my order?');
  });

  it('sends a blank prefix as no prefix', () => {
    expect(applyContext('hi', '   ')).toBe('hi');
    expect(applyContext('hi', null)).toBe('hi');
  });

  it('leaves content without the marker untouched', () => {
    expect(stripContext('Where is my order?')).toBe('Where is my order?');
  });
});

describe('toNextRoute', () => {
  it('routes through the catch-all params, sync and async', async () => {
    const { handler } = setup();
    const route = toNextRoute(handler);

    const sync = await route.GET(new Request(`${BASE}/threads`), { params: { path: ['threads'] } });
    const asyn = await route.GET(new Request(`${BASE}/threads`), { params: Promise.resolve({ path: ['threads'] }) });
    expect(sync.status).toBe(200);
    expect(asyn.status).toBe(200);
    expect((await sync.json()) as any).toEqual({ success: true, data: [] });
  });

  it('lets the subpath win when the mount path looks like a route', async () => {
    const { handler } = setup();
    const route = toNextRoute(handler);
    // Mounted at /api/threads: the URL carries "threads" twice, the subpath is just "threads".
    const res = await route.GET(new Request('https://app.test/api/threads/threads'), { params: { path: ['threads'] } });
    expect(res.status).toBe(200);
    expect((await res.json()) as any).toEqual({ success: true, data: [] });
  });

  it('forwards the method, headers and body', async () => {
    const { api, handler } = setup();
    api.reply(threadOk());
    const route = toNextRoute(handler);

    const res = await route.POST(new Request(`${BASE}/threads`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'From Next' }),
    }), { params: { path: ['threads'] } });
    expect(res.status).toBe(201);
    expect(api.calls.at(-1)!.body).toEqual({ name: 'From Next' });
  });
});

describe('toExpressRouter', () => {
  function expressReq(overrides: Record<string, unknown> = {}) {
    const listeners: Record<string, Array<(...args: never[]) => void>> = {};
    const req: any = {
      method: 'GET',
      url: '/threads',
      protocol: 'http',
      get: (name: string) => (name === 'host' ? 'localhost:3000' : null),
      headers: { 'content-type': 'application/json' },
      on: (event: string, cb: (...args: never[]) => void) => {
        (listeners[event] ??= []).push(cb);
        return req;
      },
      emit: (event: string, ...args: never[]) => (listeners[event] ?? []).forEach((cb) => cb(...(args as never[]))),
      ...overrides,
    };
    if (typeof overrides.rawBody === 'string') {
      setTimeout(() => {
        req.emit('data', overrides.rawBody as never);
        req.emit('end');
      }, 0);
    }
    return req;
  }

  function expressRes() {
    const res: any = {
      statusCode: 0,
      headers: {} as Record<string, string>,
      ended: undefined as string | undefined,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      setHeader(name: string, value: string) {
        this.headers[name] = value;
        return this;
      },
      end(body?: string) {
        this.ended = body;
        return this;
      },
    };
    return res;
  }

  it('handles a request with a raw body, mounted at its path', async () => {
    const { api, handler } = setup();
    api.reply(threadOk());
    const middleware = toExpressRouter(handler);
    const res = expressRes();

    await middleware(expressReq({ method: 'POST', url: '/threads', rawBody: '{"title":"Via express"}' }), res);
    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.ended as string)).toMatchObject({ success: true, data: { title: 'Via express' } });
    expect(api.calls.at(-1)!.body).toEqual({ name: 'Via express' });
  });

  it('uses a parsed req.body when the app mounted a body parser', async () => {
    const { api, handler } = setup();
    api.reply(threadOk());
    const middleware = toExpressRouter(handler);
    const res = expressRes();

    await middleware(expressReq({ method: 'POST', url: '/threads', body: { title: 'Parsed' } }), res);
    expect(res.statusCode).toBe(201);
    expect(api.calls.at(-1)!.body).toEqual({ name: 'Parsed' });
  });

  it('aborts the request when the browser goes away before the answer', async () => {
    let seen: AbortSignal | null = null;
    const slow = {
      handle: (request: Request) =>
        new Promise<Response>((resolve) => {
          seen = request.signal;
          request.signal.addEventListener('abort', () => resolve(new Response('{}', { status: 400 })));
        }),
    };
    const closeListeners: Array<() => void> = [];
    const res = { ...expressRes(), writableFinished: false, on: (_e: string, cb: () => void) => closeListeners.push(cb) };
    const done = toExpressRouter(slow)(expressReq({ method: 'GET', url: '/threads/T1/messages?after=m1&wait=25' }), res);
    await new Promise((r) => setTimeout(r, 0));
    expect(seen!.aborted).toBe(false);
    closeListeners.forEach((cb) => cb());
    await done;
    expect(seen!.aborted).toBe(true);
  });

  it("passes Express's own req to auth, so sign-in middleware's req.user can be read", async () => {
    const seen: unknown[] = [];
    const { handler } = setup({
      auth: (_request, req) => {
        seen.push(req);
        return (req as { user?: { id: string } } | undefined)?.user?.id ?? null;
      },
    });
    const middleware = toExpressRouter(handler);

    const signedIn = expressReq({ method: 'GET', url: '/bogus', user: { id: 'user_1' } });
    const res = expressRes();
    await middleware(signedIn, res);
    expect(seen[0]).toBe(signedIn);
    expect(res.statusCode).toBe(404); // past auth: the route is what is missing

    const signedOut = expressRes();
    await middleware(expressReq({ method: 'GET', url: '/threads' }), signedOut);
    expect(signedOut.statusCode).toBe(401);
  });

  it('gives auth undefined as its second argument when handle() gets only a Request', async () => {
    let second: unknown = 'not called';
    const { call } = setup({
      auth: (_request, native) => {
        second = native;
        return 'user_1';
      },
    });
    await call('GET', '/bogus');
    expect(second).toBeUndefined();
  });

  it('answers the handler error shape', async () => {
    const { handler } = setup();
    const middleware = toExpressRouter(handler);
    const res = expressRes();

    await middleware(expressReq({ method: 'GET', url: '/bogus' }), res);
    expect(res.statusCode).toBe(404);
    expect(JSON.parse(res.ended as string)).toMatchObject({ success: false, error: 'not_found' });
  });
});

/** The daily limit on empty threads and groups, the history cursor, and the memory limiter's sweep. */

import { describe, expect, it, vi } from 'vitest';
import { Humanik } from '../humanikClient.js';
import { FakeHumanikApi, HUMA_ID, ok } from '../testing/fakeHumanikApi.js';
import { memoryLimiter } from './concurrency/memoryLimiter.js';
import { createHumaChatHandler } from './humaChatHandler.js';
import { createHumaGroupHandler } from './humaGroupHandler.js';
import { memoryGroups } from './store/memoryGroups.js';
import { memoryOwnership } from './store/memoryOwnership.js';

const clientOf = (api: FakeHumanikApi) => new Humanik({ apiKey: 'hsk_test.hss_test', workspaceId: 'ws_1', fetch: api.fetch, maxRetries: 0 });
const post = (path: string, body: unknown) =>
  new Request(`https://app.test/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('createsPerDay', () => {
  it('refuses one more empty thread, before HumaChat is called', async () => {
    const thread = { id: 'T1', name: 'New thread', archived: false, createdAt: '2026-12-14T09:00:00.000Z', lastMessageAt: null };
    const api = new FakeHumanikApi().reply(ok({ groupChat: { id: 'pm_x' } }, 201)).reply(ok({ thread }, 201));
    const handler = createHumaChatHandler({ humaId: HUMA_ID, client: clientOf(api), auth: () => 'user_1', ownership: memoryOwnership(), limits: { createsPerDay: 1 } });
    expect((await handler.handle(post('/threads', {}))).status).toBe(201);
    const calls = api.calls.length;
    const refused = await handler.handle(post('/threads', {}));
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ error: 'create_cap', retryAfter: expect.any(Number) });
    expect(api.calls).toHaveLength(calls);
  });

  it('counts new groups', async () => {
    const api = new FakeHumanikApi();
    const handler = createHumaGroupHandler({ humas: [HUMA_ID], client: clientOf(api), auth: () => 'user_1', groups: memoryGroups(), limits: { createsPerDay: 0 } });
    expect((await handler.handle(post('/groups', { name: 'Roof' }))).status).toBe(429);
    expect(api.calls).toHaveLength(0);
  });
});

it('passes a history cursor on to HumaChat', async () => {
  const api = new FakeHumanikApi().reply(ok({ groupChat: { id: 'pm_x' } }, 201)).reply(ok({ messages: [], nextCursor: null }));
  const ownership = memoryOwnership();
  await ownership.add('user_1', { id: 'T1', title: 'x', createdAt: '2026-12-14T09:00:00.000Z' });
  const handler = createHumaChatHandler({ humaId: HUMA_ID, client: clientOf(api), auth: () => 'user_1', ownership });
  await handler.handle(new Request('https://app.test/api/threads/T1/messages?cursor=m9'));
  expect(api.calls[1]!.url.searchParams.get('cursor')).toBe('m9');
});

it('keeps a daily count when a one-minute key starts the sweep', async () => {
  vi.useFakeTimers();
  try {
    const limiter = memoryLimiter();
    await limiter.hit('u:day', 1, 86_400);
    vi.advanceTimersByTime(120_000);
    for (let i = 0; i <= 10_000; i++) await limiter.hit(`k${i}`, 5, 60);
    expect(await limiter.hit('u:day', 1, 86_400)).not.toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

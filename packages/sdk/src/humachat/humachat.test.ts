/**
 * HumaChat as an app, end to end against the fake API: the flow in apps.mdx and the cases found
 * with TradeStep StepBot (spec section 8, item 2).
 */

import { describe, expect, it } from 'vitest';
import { AnswerTimeoutError, InternalServerError, NotFoundError, RunNotStartedYetError } from '../errors/apiErrors.js';
import { FakeHumanikApi, HUMA_ID, answerId, apiMessage, fail, ok } from '../testing/fakeHumanikApi.js';
import { stopThread } from './actions/stopThread.js';
import { HumachatResource } from './humachatResource.js';
import type { DirectMessageContext } from './humachatApiShapes.js';

const DM = { groupChat: { id: 'pm_x' } };
const sent = (id = 'msg_1') => ok({ message: apiMessage({ id, senderType: 'app', senderName: 'App', content: 'Q' }) }, 201);
const page = (messages: unknown[], extra: Record<string, unknown> = {}) => ok({ messages, nextCursor: null, timedOut: false, ...extra });

async function openDm(api: FakeHumanikApi) {
  return api.humachat().openDirectMessage(HUMA_ID);
}

describe('openDirectMessage', () => {
  it('opens once per huma and caches it', async () => {
    const api = new FakeHumanikApi().reply(ok(DM, 201));
    const hc = api.humachat();
    const [a, b] = await Promise.all([hc.openDirectMessage(HUMA_ID), hc.openDirectMessage(HUMA_ID)]);
    expect(a).toBe(b);
    expect(a.id).toBe('pm_x');
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]!.body).toEqual({ workspaceId: 'ws_1', recipientId: HUMA_ID, recipientType: 'ai' });
  });

  it('does not cache a failure', async () => {
    const api = new FakeHumanikApi().reply(fail(403, 'Forbidden')).reply(ok(DM, 201));
    const hc = api.humachat({ maxRetries: 0 });
    await expect(hc.openDirectMessage(HUMA_ID)).rejects.toThrow();
    await expect(hc.openDirectMessage(HUMA_ID)).resolves.toMatchObject({ id: 'pm_x' });
  });
});

describe('send and wait', () => {
  it('sends to the thread and waits through two timed-out polls to the answer', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(sent('msg_1'))
      .reply(page([], { timedOut: true }))
      .reply(page([], { timedOut: true }))
      .reply(page([apiMessage({ id: answerId(1), content: 'Answer', replyTo: { messageId: 'msg_1' } })]));
    const dm = await openDm(api);
    const s = await dm.messages.send({ threadId: 'T1', content: 'Q' });
    expect(api.calls[1]!.body).toEqual({ workspaceId: 'ws_1', threadId: 'T1', content: 'Q' });

    const answer = await s.waitForAnswer();
    expect(answer.outcome).toBe('answered');
    expect(answer.message.content).toBe('Answer');
    const poll = api.calls[2]!.url.searchParams;
    expect([poll.get('threadId'), poll.get('after'), poll.get('wait')]).toEqual(['T1', 'msg_1', '50']);
  });

  it('does not retry a send on a 5xx', async () => {
    const api = new FakeHumanikApi().reply(ok(DM, 201)).reply(fail(500, 'boom'));
    const dm = await openDm(api);
    await expect(dm.messages.send({ threadId: 'T1', content: 'Q' })).rejects.toBeInstanceOf(InternalServerError);
    expect(api.calls.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/messages'))).toHaveLength(1);
  });

  it('moves the after cursor to the newest message, including a 77-character id', async () => {
    const other = answerId(7);
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      // newest first, as the API sends it
      .reply(page([apiMessage({ id: other, content: 'to someone else', replyTo: { messageId: 'msg_0' } }), apiMessage({ id: 'h1', senderType: 'human' })]))
      .reply(page([apiMessage({ id: answerId(8), replyTo: { messageId: 'msg_1' } })]));
    const dm = await openDm(api);
    const answer = await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1' });
    expect(answer.outcome).toBe('answered');
    expect(api.calls[2]!.url.searchParams.get('after')).toBe(other);
  });

  it('matches an answer to several waiting messages by answersMessageIds', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(page([apiMessage({ id: answerId(2), replyTo: { messageId: 'msg_0' }, answersMessageIds: ['msg_0', 'msg_1'] })]));
    const dm = await openDm(api);
    expect((await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1' })).outcome).toBe('answered');
  });

  it('reports a stopped answer', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(page([apiMessage({ id: answerId(3), content: '#', replyTo: { messageId: 'msg_1' }, run: { status: 'stopped' } })]));
    const dm = await openDm(api);
    const a = await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1' });
    expect(a.outcome).toBe('stopped');
    expect(a.message.content).toBe('#');
  });

  it.each(['timeout', 'error', 'no_answer', 'some_new_code'])('reports run_failed %s as failed with its code', async (code) => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(page([apiMessage({ id: 'f', replyTo: { messageId: 'msg_1' }, systemLine: { kind: 'run_failed', code } })]));
    const dm = await openDm(api);
    expect(await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1' })).toMatchObject({ outcome: 'failed', code });
  });

  it.each(['huma_busy', 'insufficient_balance', 'unreachable'])('reports a run_not_started line with no replyTo (%s)', async (code) => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(page([apiMessage({ id: `wakefail_x_${code}`, systemLine: { kind: 'run_not_started', code } })]));
    const dm = await openDm(api);
    expect(await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1' })).toMatchObject({ outcome: 'not_started', code });
  });

  it('throws AnswerTimeoutError at its time limit', async () => {
    const api = new FakeHumanikApi().reply(ok(DM, 201)).reply(page([], { timedOut: true }));
    const dm = await openDm(api);
    const err = await dm.waitForAnswer({ threadId: 'T1', messageId: 'msg_1', timeout: 30 }).catch((e) => e);
    expect(err).toBeInstanceOf(AnswerTimeoutError);
    expect(err.messageId).toBe('msg_1');
  });
});

describe('messages', () => {
  it('list returns oldest first; listAll walks every page and yields oldest first', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(ok({ messages: [apiMessage({ id: 'm4' }), apiMessage({ id: 'm3' })], nextCursor: 'm3' }))
      .reply(ok({ messages: [apiMessage({ id: 'm2' }), apiMessage({ id: 'm1' })], nextCursor: null }));
    const dm = await openDm(api);
    const ids: string[] = [];
    for await (const m of dm.messages.listAll({ threadId: 'T1' })) ids.push(m.id);
    expect(ids).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(api.calls[2]!.url.searchParams.get('cursor')).toBe('m3');
  });

  it('poll gives the request its wait plus a margin, above the client timeout', async () => {
    // The API holds a long-poll open for `wait` seconds; a 20 ms client timeout must not cut it.
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(() => new Promise((r) => setTimeout(() => r(page([], { timedOut: true })), 60)));
    const hc = new HumachatResource(api.http({ timeout: 20, maxRetries: 0 }), 'ws_1', 20);
    const dm = await hc.openDirectMessage(HUMA_ID);
    const r = await dm.messages.poll({ threadId: 'T1', after: 'msg_1', wait: 1 });
    expect(r.timedOut).toBe(true);
  });

  it('watch yields new messages until aborted', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(page([apiMessage({ id: 'b' }), apiMessage({ id: 'a' })]))
      .reply(page([apiMessage({ id: 'c' })]))
      .reply(page([], { timedOut: true }));
    const dm = await openDm(api);
    const controller = new AbortController();
    const seen: string[] = [];
    for await (const m of dm.messages.watch({ threadId: 'T1', after: 'msg_1', signal: controller.signal })) {
      seen.push(m.id);
      if (seen.length === 3) controller.abort();
    }
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(api.calls[2]!.url.searchParams.get('after')).toBe('b');
  });
});

describe('threads', () => {
  it('create, get (with status), rename, archive', async () => {
    const thread = { id: 'T1', name: 'Customer 1', archived: false, createdAt: '2026-12-11T10:00:00.000Z' };
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(ok({ thread }, 201))
      .reply(ok({ thread: { ...thread, activity: { [HUMA_ID]: { messageId: 'msg_1' } } } }))
      .reply(ok({ thread: { ...thread, name: 'Renamed' } }))
      .reply(ok({ thread: { ...thread, archived: true } }));
    const dm = await openDm(api);
    expect((await dm.threads.create({ name: 'Customer 1' })).id).toBe('T1');
    expect(api.calls[1]!.url.searchParams.get('workspaceId')).toBe('ws_1');
    expect(await dm.threads.get('T1')).toMatchObject({ status: 'working', workingOn: ['msg_1'], progress: null });
    expect((await dm.threads.rename('T1', 'Renamed')).name).toBe('Renamed');
    expect(api.calls[3]!.body).toEqual({ workspaceId: 'ws_1', name: 'Renamed' });
    expect((await dm.threads.archive('T1')).archived).toBe(true);
    expect(api.calls[4]!.body).toEqual({ workspaceId: 'ws_1', archived: true });
  });

  it('unqueue finds the queue key and deletes the waiting message', async () => {
    const api = new FakeHumanikApi()
      .reply(ok(DM, 201))
      .reply(ok({ thread: { id: 'T1', queue: { office_9: [{ messageId: 'msg_2' }] } } }))
      .reply(ok({}));
    const dm = await openDm(api);
    await dm.threads.unqueue('T1', 'msg_2');
    expect(api.calls[2]!.method).toBe('DELETE');
    expect(api.calls[2]!.url.pathname).toBe('/api/v1/group-chats/pm_x/threads/T1/queue/office_9/msg_2');
  });

  it('unqueue of a message that is not waiting is NotFoundError', async () => {
    const api = new FakeHumanikApi().reply(ok(DM, 201)).reply(ok({ thread: { id: 'T1' } }));
    const dm = await openDm(api);
    await expect(dm.threads.unqueue('T1', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('stop', () => {
  const ctx = (api: FakeHumanikApi): DirectMessageContext => ({ http: api.http({ maxRetries: 0 }), workspaceId: 'ws_1', chatId: 'pm_x', humaId: HUMA_ID });
  const fast = { intervalMs: 1, maxWaitMs: 50 };

  it('retries a 409 not-started-yet, then stops', async () => {
    const api = new FakeHumanikApi().reply(fail(409, 'The run has not started yet')).reply(ok({ runId: 'r1', cancelled: true }));
    expect(await stopThread(ctx(api), 'T1', {}, fast)).toEqual({ stopped: true, runId: 'r1' });
    expect(api.calls).toHaveLength(2);
    expect(api.calls[0]!.body).toEqual({ workspaceId: 'ws_1' });
  });

  it('throws RunNotStartedYetError when told not to retry', async () => {
    const api = new FakeHumanikApi().reply(fail(409, 'The run has not started yet'));
    await expect(stopThread(ctx(api), 'T1', { retryNotStarted: false }, fast)).rejects.toBeInstanceOf(RunNotStartedYetError);
  });

  it('gives up with RunNotStartedYetError after its time limit', async () => {
    const api = new FakeHumanikApi().reply(fail(409, 'The run has not started yet'));
    await expect(stopThread(ctx(api), 'T1', {}, { intervalMs: 5, maxWaitMs: 20 })).rejects.toBeInstanceOf(RunNotStartedYetError);
  });

  it('a 400 means nothing is running', async () => {
    const api = new FakeHumanikApi().reply(fail(400, 'Nothing is running in this chat'));
    expect(await stopThread(ctx(api), 'T1', {}, fast)).toEqual({ stopped: false, reason: 'nothing_running' });
  });
});

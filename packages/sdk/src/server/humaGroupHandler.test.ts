/**
 * createHumaGroupHandler end to end against the stateful group fake (docs/specs/groups.md): groups
 * per user, the humas allowlist, members, shared threads, mentions, the from line, stop by huma.
 */

import { describe, expect, it } from 'vitest';
import { Humanik } from '../humanikClient.js';
import { FakeGroupPlatform, SALES_HUMA, SUPPORT_HUMA } from '../testing/fakeGroupPlatform.js';
import { createHumaGroupHandler, matchGroupRoute, type HumaGroupHandlerOptions } from './humaGroupHandler.js';
import { memoryGroups } from './store/memoryGroups.js';
import { applyAuthor, readAuthor } from './services/authorLine.js';

const BASE = 'https://app.test/api/groups';
const OTHER_HUMA = '11111111-2222-4333-8444-555555555555';

function setup(opts: Partial<HumaGroupHandlerOptions> = {}) {
  const platform = new FakeGroupPlatform();
  const client = new Humanik({ apiKey: 'hsk_test.hss_test', workspaceId: 'ws_1', fetch: platform.fetch, timeout: 5_000, maxRetries: 0 });
  const groups = memoryGroups();
  let user: string | null = 'u_ana';
  const names: Record<string, string> = { u_ana: 'Ana Ruiz', u_ben: 'Ben Ode' };
  const handler = createHumaGroupHandler({
    client,
    humas: [{ id: SALES_HUMA, name: 'Sales' }, { id: SUPPORT_HUMA, name: 'Support' }],
    auth: () => user,
    author: () => (user ? names[user] ?? null : null),
    groups,
    maxWait: 2,
    ...opts,
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await handler.handle(
      new Request(BASE + path, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }),
    );
    return { status: res.status, json: (await res.json()) as any };
  };
  return { platform, groups, call, as: (u: string | null) => (user = u) };
}

async function withGroup(opts: Partial<HumaGroupHandlerOptions> = {}) {
  const s = setup(opts);
  const made = await s.call('POST', '/groups', { name: 'Roof leads', humaIds: [SALES_HUMA, SUPPORT_HUMA] });
  return { ...s, groupId: made.json.data.id as string };
}

describe('routes', () => {
  it('matches every route, with or without the mount path', () => {
    expect(matchGroupRoute('GET', '/api/groups/humas')).toEqual({ action: 'listHumas' });
    expect(matchGroupRoute('POST', '/groups')).toEqual({ action: 'createGroup' });
    expect(matchGroupRoute('DELETE', '/x/groups/g1/members/h1')).toEqual({ action: 'removeHuma', groupId: 'g1', memberId: 'h1' });
    expect(matchGroupRoute('POST', '/groups/g1/threads/new/messages')).toEqual({ action: 'send', groupId: 'g1', threadId: 'new' });
    expect(matchGroupRoute('POST', '/groups/g1/threads/T1/stop')).toEqual({ action: 'stop', groupId: 'g1', threadId: 'T1' });
    expect(matchGroupRoute('PUT', '/groups/g1')).toBeNull();
    expect(matchGroupRoute('GET', '/elsewhere')).toBeNull();
  });

  it('answers 401 when not signed in, and 503 with no humas', async () => {
    const s = setup();
    s.as(null);
    expect((await s.call('GET', '/groups')).status).toBe(401);
    const empty = setup({ humas: [] });
    expect((await empty.call('GET', '/groups')).json.error).toBe('not_configured');
  });
});

describe('groups', () => {
  it('makes a group with the app and the humi, and lists it for its maker only', async () => {
    const { platform, call, as, groupId } = await withGroup();
    const g = platform.groups.get(groupId)!;
    expect(g.members.map((m) => m.memberType)).toEqual(['app', 'ai', 'ai']);

    const mine = await call('GET', '/groups');
    expect(mine.json.data).toEqual([expect.objectContaining({ id: groupId, name: 'Roof leads' })]);

    as('u_ben');
    expect((await call('GET', '/groups')).json.data).toEqual([]);
    // Not Ben's group: 404, and HumaChat is not called.
    const before = platform.calls.length;
    expect((await call('GET', `/groups/${groupId}`)).status).toBe(404);
    expect(platform.calls.length).toBe(before);
  });

  it('lists each group with up to three faces: humi first, never the app or the user', async () => {
    const { platform, call, groupId } = await withGroup();
    platform.personJoins(groupId, 'u_ana', 'Ana Ruiz');
    platform.personJoins(groupId, 'u_cy', 'Cy Park');
    platform.personJoins(groupId, 'u_dee', 'Dee Lo');
    const list = await call('GET', '/groups');
    expect(list.json.data[0].faces).toEqual([
      { id: SALES_HUMA, kind: 'huma', name: 'Sales' },
      { id: SUPPORT_HUMA, kind: 'huma', name: 'Support' },
      { id: 'u_cy', kind: 'person', name: 'Cy Park' },
    ]);
  });

  it('still lists a group whose members cannot be read, with no faces', async () => {
    const { platform, call, groupId } = await withGroup();
    platform.failMembersOf.add(groupId);
    const list = await call('GET', '/groups');
    expect(list.status).toBe(200);
    expect(list.json.data).toEqual([expect.objectContaining({ id: groupId, faces: [] })]);
  });

  it('shares a group when the app adds another user to the store', async () => {
    const { groups, call, as, groupId } = await withGroup();
    await groups.add('u_ben', { id: groupId, name: 'Roof leads', createdAt: new Date().toISOString() });
    as('u_ben');
    const got = await call('GET', `/groups/${groupId}`);
    expect(got.status).toBe(200);
    expect(got.json.data.members).toEqual([
      { id: null, kind: 'app', name: 'Test app' },
      { id: SALES_HUMA, kind: 'huma', name: 'Sales' },
      { id: SUPPORT_HUMA, kind: 'huma', name: 'Support' },
    ]);
  });

  it('refuses a huma that is not in the list, before calling HumaChat', async () => {
    const s = setup();
    const res = await s.call('POST', '/groups', { name: 'X', humaIds: [OTHER_HUMA] });
    expect(res.json.error).toBe('huma_not_allowed');
    expect(s.platform.calls).toEqual([]);
    expect((await s.call('POST', '/groups', { name: '  ' })).json.error).toBe('invalid_request');
  });

  it('lists the humas a user may add', async () => {
    const s = setup({ humas: [SALES_HUMA, { id: SUPPORT_HUMA, name: 'Support' }, SALES_HUMA] });
    expect((await s.call('GET', '/humas')).json.data).toEqual([
      { id: SALES_HUMA, name: SALES_HUMA },
      { id: SUPPORT_HUMA, name: 'Support' },
    ]);
  });

  it('renames and deletes for every user in the group', async () => {
    const { platform, groups, call, groupId } = await withGroup();
    await groups.add('u_ben', { id: groupId, name: 'Roof leads', createdAt: new Date().toISOString() });
    expect((await call('PATCH', `/groups/${groupId}`, { name: 'Metal roofs' })).json.data.name).toBe('Metal roofs');
    expect(platform.groups.get(groupId)!.name).toBe('Metal roofs');
    expect((await groups.list('u_ben'))[0]!.name).toBe('Metal roofs');

    expect((await call('DELETE', `/groups/${groupId}`)).status).toBe(200);
    expect(platform.groups.has(groupId)).toBe(false);
    expect(await groups.list('u_ben')).toEqual([]);
  });

  it('adds and removes humi from the list only', async () => {
    const s = setup();
    const made = await s.call('POST', '/groups', { name: 'Solo' });
    const g = made.json.data.id;
    const added = await s.call('POST', `/groups/${g}/members`, { humaId: SALES_HUMA });
    expect(added.status).toBe(201);
    expect(added.json.data).toEqual({ id: SALES_HUMA, kind: 'huma', name: 'Sales' });
    expect((await s.call('POST', `/groups/${g}/members`, { humaId: OTHER_HUMA })).json.error).toBe('huma_not_allowed');
    // The app itself can never be removed through the route.
    expect((await s.call('DELETE', `/groups/${g}/members/sa_app`)).json.error).toBe('huma_not_allowed');
    // HumaChat's own refusals: already in the group (400), a huma the key may not use (403).
    const again = await s.call('POST', `/groups/${g}/members`, { humaId: SALES_HUMA });
    expect([again.status, again.json.error]).toEqual([400, 'huma_refused']);
    s.platform.usable.delete(SUPPORT_HUMA);
    const denied = await s.call('POST', `/groups/${g}/members`, { humaId: SUPPORT_HUMA });
    expect([denied.status, denied.json.error]).toEqual([403, 'huma_refused']);
    const create = await s.call('POST', '/groups', { name: 'Y', humaIds: [SUPPORT_HUMA] });
    expect([create.status, create.json.error]).toEqual([400, 'huma_refused']);
    expect((await s.call('DELETE', `/groups/${g}/members/${SALES_HUMA}`)).status).toBe(200);
    expect(s.platform.groups.get(g)!.members.map((m) => m.id)).toEqual(['sa_app']);
  });
});

describe('messages', () => {
  it('sends with mentions and the from line, and wakes only the mentioned huma', async () => {
    const { platform, call, groupId } = await withGroup();
    const res = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Price this roof\nplease', mentions: [SALES_HUMA] });
    expect(res.status).toBe(202);
    const threadId = res.json.data.threadId;
    const sentBody = platform.calls.find((c) => c.method === 'POST' && c.path.endsWith('/messages'))!.body;
    expect(sentBody.mentions).toEqual([{ memberId: SALES_HUMA, displayName: 'Sales', type: 'direct' }]);
    expect(sentBody.content).toBe('[humanik-from user="u_ana"]Ana Ruiz[/humanik-from]\nPrice this roof\nplease');

    const status = await call('GET', `/groups/${groupId}/threads/${threadId}`);
    expect(status.json.data).toMatchObject({ status: 'working', workingBy: [SALES_HUMA] });
    const list = await call('GET', `/groups/${groupId}/threads`);
    expect(list.json.data[0]).toMatchObject({ id: threadId, title: 'Price this roof', workingBy: [SALES_HUMA] });
  });

  it('wakes everyone without mentions by default, as HumaChat does for a person, and nobody with unmentioned: nobody', async () => {
    const a = await withGroup({ unmentioned: 'nobody' });
    const t1 = (await a.call('POST', `/groups/${a.groupId}/threads/new/messages`, { text: 'Just a note' })).json.data.threadId;
    expect((await a.call('GET', `/groups/${a.groupId}/threads/${t1}`)).json.data.workingBy).toEqual([]);

    const b = await withGroup();
    const t2 = (await b.call('POST', `/groups/${b.groupId}/threads/new/messages`, { text: 'Anyone?' })).json.data.threadId;
    expect((await b.call('GET', `/groups/${b.groupId}/threads/${t2}`)).json.data.workingBy.sort()).toEqual([SALES_HUMA, SUPPORT_HUMA].sort());
  });

  it('refuses a mention of a huma not in the list', async () => {
    const { call, groupId } = await withGroup();
    const res = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Hi', mentions: [OTHER_HUMA] });
    expect(res.json.error).toBe('huma_not_allowed');
  });

  it('shows who wrote each line, to each user', async () => {
    const { platform, groups, call, as, groupId } = await withGroup();
    await groups.add('u_ben', { id: groupId, name: 'Roof leads', createdAt: new Date().toISOString() });
    const sent = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Hello', mentions: ['all'] });
    const threadId = sent.json.data.threadId;
    platform.answer(groupId, threadId, SALES_HUMA, { content: 'Hi Ana', replyTo: sent.json.data.messageId });

    const mine = (await call('GET', `/groups/${groupId}/threads/${threadId}/messages`)).json.data.messages;
    expect(mine[0]).toMatchObject({ role: 'user', content: 'Hello', author: { name: 'Ana Ruiz', isYou: true }, huma: null });
    expect(mine[1]).toMatchObject({ role: 'assistant', content: 'Hi Ana', author: null, huma: { id: SALES_HUMA, name: 'Sales' } });

    as('u_ben');
    const bens = (await call('GET', `/groups/${groupId}/threads/${threadId}/messages`)).json.data.messages;
    expect(bens[0].author).toEqual({ name: 'Ana Ruiz', isYou: false });
  });

  it('names a person who writes in HumaChat itself, and marks the viewer', async () => {
    const { platform, groups, call, as, groupId } = await withGroup();
    await groups.add('u_ben', { id: groupId, name: 'Roof leads', createdAt: new Date().toISOString() });
    const sent = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Hello', mentions: ['all'] });
    const threadId = sent.json.data.threadId;
    platform.personSays(groupId, threadId, 'u_ben', 'Ben Ortiz', 'Sent from the console');

    const ana = (await call('GET', `/groups/${groupId}/threads/${threadId}/messages`)).json.data.messages;
    expect(ana[1]).toMatchObject({ role: 'user', content: 'Sent from the console', author: { name: 'Ben Ortiz', isYou: false }, huma: null });
    as('u_ben');
    const ben = (await call('GET', `/groups/${groupId}/threads/${threadId}/messages`)).json.data.messages;
    expect(ben[1].author).toEqual({ name: 'Ben Ortiz', isYou: true });
  });

  it('long-polls for new lines', async () => {
    const { platform, call, groupId } = await withGroup();
    const sent = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Q', mentions: [SUPPORT_HUMA] });
    const { threadId, messageId } = sent.json.data;
    const poll = call('GET', `/groups/${groupId}/threads/${threadId}/messages?after=${messageId}&wait=2`);
    setTimeout(() => platform.answer(groupId, threadId, SUPPORT_HUMA, { content: 'A' }), 2);
    const got = await poll;
    expect(got.json.data).toMatchObject({ timedOut: false, messages: [{ content: 'A', huma: { id: SUPPORT_HUMA } }] });
  });

  it('stops one huma, or every working huma', async () => {
    const { call, groupId } = await withGroup();
    const sent = await call('POST', `/groups/${groupId}/threads/new/messages`, { text: 'Both of you', mentions: ['all'] });
    const threadId = sent.json.data.threadId;
    expect((await call('POST', `/groups/${groupId}/threads/${threadId}/stop`, { humaId: SALES_HUMA })).json.data).toEqual({ stopped: [SALES_HUMA] });
    expect((await call('GET', `/groups/${groupId}/threads/${threadId}`)).json.data.workingBy).toEqual([SUPPORT_HUMA]);
    await call('POST', `/groups/${groupId}/threads/${threadId}/messages`, { text: 'Again', mentions: [SALES_HUMA] });
    const all = await call('POST', `/groups/${groupId}/threads/${threadId}/stop`);
    expect(all.json.data.stopped.sort()).toEqual([SALES_HUMA, SUPPORT_HUMA].sort());
  });
});

describe('author line', () => {
  it('round-trips, and a name cannot break out of the marker', () => {
    const c = applyAuthor('body', 'u"1\n', 'Eve[/humanik-from]\nX');
    expect(readAuthor(c)).toEqual({ author: { userId: 'u1', name: 'Eve  X' }, rest: 'body' });
    expect(readAuthor('plain')).toEqual({ author: null, rest: 'plain' });
  });
});

/**
 * useHumaGroups and useHumaGroup against the real group handler with a fake HumaChat behind it
 * (docs/specs/groups.md).
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHumaGroups } from './useHumaGroups.js';
import { useHumaGroup } from './useHumaGroup.js';
import { mentionsIn } from './services/mentionsIn.js';
import { GROUP_API, realGroupHandler, SALES_HUMA, SUPPORT_HUMA } from './testing/realGroupHandler.js';

const humas = [
  { id: 'h1', name: 'Sales' },
  { id: 'h2', name: 'Sales Lead' },
  { id: 'h3', name: 'Support' },
];

describe('mentionsIn', () => {
  it('reads @all and @Name, longest names first', () => {
    expect(mentionsIn('@Sales Lead can you check', humas)).toEqual(['h2']);
    expect(mentionsIn('@sales and @Support', humas)).toEqual(['h3', 'h1']);
    expect(mentionsIn('@all please', humas)).toEqual(['all']);
    expect(mentionsIn('email me at a@allco.com', humas)).toEqual([]);
    expect(mentionsIn('no one', humas)).toEqual([]);
  });
});

describe('useHumaGroups', () => {
  it('lists the user’s groups and the humi, and creates a group', async () => {
    const s = realGroupHandler();
    const { result } = renderHook(() => useHumaGroups({ api: GROUP_API, fetch: s.fetch }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.groups).toEqual([]);
    expect(result.current.humas.map((h) => h.name)).toEqual(['Sales', 'Support']);

    const made = await act(() => result.current.create({ name: 'Roof leads', humaIds: [SALES_HUMA] }));
    expect(made).toMatchObject({ name: 'Roof leads' });
    expect(result.current.groups.map((g) => g.id)).toEqual([made!.id]);

    const refused = await act(() => result.current.create({ name: 'X', humaIds: ['not-offered'] }));
    expect(refused).toBeNull();
    expect(result.current.error?.code).toBe('huma_not_allowed');
  });
});

async function groupWithHumi() {
  const s = realGroupHandler();
  const res = await s.handler.handle(
    new Request(`${GROUP_API}/groups`, { method: 'POST', body: JSON.stringify({ name: 'Roof leads', humaIds: [SALES_HUMA, SUPPORT_HUMA] }) }),
  );
  const groupId = ((await res.json()) as any).data.id as string;
  return { ...s, groupId };
}

describe('useHumaGroup', () => {
  it('loads members, sends with mentions from the text, and shows the answer live', async () => {
    const s = await groupWithHumi();
    const { result } = renderHook(() => useHumaGroup({ api: GROUP_API, fetch: s.fetch, groupId: s.groupId, statusInterval: 20 }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.group).toEqual({ id: s.groupId, name: 'Roof leads' });
    expect(result.current.humas.map((h) => h.name)).toEqual(['Sales', 'Support']);
    expect(result.current.threadId).toBeNull();

    const sent = await act(() => result.current.send('@Sales price this roof'));
    expect(sent).not.toBeNull();
    expect(result.current.threadId).toBe(sent!.threadId);
    const body = s.platform.calls.find((c) => c.method === 'POST' && c.path.endsWith('/messages'))!.body;
    expect(body.mentions).toEqual([{ memberId: SALES_HUMA, displayName: 'Sales', type: 'direct' }]);
    await waitFor(() => expect(result.current.working).toEqual([SALES_HUMA]));

    act(() => {
      s.platform.answer(s.groupId, sent!.threadId, SALES_HUMA, { content: 'About $9,000.', replyTo: sent!.messageId });
    });
    await waitFor(() => expect(result.current.messages.map((m) => m.content)).toEqual(['@Sales price this roof', 'About $9,000.']));
    expect(result.current.messages[0]).toMatchObject({ author: { name: 'Ana Ruiz', isYou: true }, pending: false });
    expect(result.current.messages[1]).toMatchObject({ role: 'assistant', huma: { id: SALES_HUMA, name: 'Sales' } });
    await waitFor(() => expect(result.current.working).toEqual([]));
    expect(result.current.threads.map((t) => t.id)).toEqual([sent!.threadId]);
  });

  it('shows lines another user sends, and stops one huma', async () => {
    const s = await groupWithHumi();
    await s.groups.add('u_ben', { id: s.groupId, name: 'Roof leads', createdAt: new Date().toISOString() });
    const ana = renderHook(() => useHumaGroup({ api: GROUP_API, fetch: s.fetch, groupId: s.groupId, statusInterval: 20 }));
    await waitFor(() => expect(ana.result.current.status).toBe('idle'));
    const sent = await act(() => ana.result.current.send('Both of you look at this', { mentions: ['all'] }));
    await waitFor(() => expect([...ana.result.current.working].sort()).toEqual([SALES_HUMA, SUPPORT_HUMA].sort()));

    // Ben posts in the same thread, through the handler as himself.
    s.user.id = 'u_ben';
    await s.handler.handle(
      new Request(`${GROUP_API}/groups/${s.groupId}/threads/${sent!.threadId}/messages`, { method: 'POST', body: JSON.stringify({ text: 'Adding photos' }) }),
    );
    s.user.id = 'u_ana';
    await waitFor(() => expect(ana.result.current.messages.at(-1)).toMatchObject({ content: 'Adding photos', author: { name: 'Ben Ode', isYou: false } }));

    const stopped = await act(() => ana.result.current.stop(SUPPORT_HUMA));
    expect(stopped).toEqual([SUPPORT_HUMA]);
    await waitFor(() => expect(ana.result.current.working).toEqual([SALES_HUMA]));
  });

  it('adds and removes a huma, renames, and opens a thread by id', async () => {
    const s = await groupWithHumi();
    const { result } = renderHook(() => useHumaGroup({ api: GROUP_API, fetch: s.fetch, groupId: s.groupId }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(await act(() => result.current.removeHuma(SUPPORT_HUMA))).toBe(true);
    expect(result.current.humas.map((h) => h.id)).toEqual([SALES_HUMA]);
    expect(await act(() => result.current.addHuma(SUPPORT_HUMA))).toBe(true);
    expect(result.current.humas.map((h) => h.id)).toEqual([SALES_HUMA, SUPPORT_HUMA]);
    expect(await act(() => result.current.addHuma('not-offered'))).toBe(false);
    expect(result.current.error?.code).toBe('huma_not_allowed');
    expect(await act(() => result.current.rename('Metal roofs'))).toBe(true);
    expect(result.current.group?.name).toBe('Metal roofs');

    const first = await act(() => result.current.send('One'));
    act(() => result.current.select(null));
    expect(result.current.messages).toEqual([]);
    act(() => result.current.select(first!.threadId));
    await waitFor(() => expect(result.current.messages.map((m) => m.content)).toEqual(['One']));
  });
});

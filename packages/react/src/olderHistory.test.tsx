/** Older history: `loadOlder` over the real route handler, and an album cut by a page's end. */

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { prependOlder } from './services/messageList.js';
import { API, realRouteHandler } from './testing/realRouteHandler.js';
import type { HumaChatMessage } from './types.js';
import { useHumaChat } from './useHumaChat.js';

async function longThread(count: number) {
  const s = realRouteHandler();
  s.platform.seedThread('T_long');
  await s.ownership.add('user_1', { id: 'T_long', title: 'Long', createdAt: '2026-12-15T10:00:00.000Z' });
  const ids = Array.from({ length: count }, (_, i) => s.platform.seedUserLine('T_long', `line ${i}`));
  return { ...s, ids };
}

describe('loadOlder', () => {
  it('reads page after page to the start, in order, and never calls onAnswer', async () => {
    const { fetch, ids } = await longThread(230);
    const onAnswer = vi.fn();
    const { result, unmount } = renderHook(() => useHumaChat({ api: API, fetch, threadId: 'T_long', onAnswer }));
    await waitFor(() => expect(result.current.messages).toHaveLength(100));
    expect(result.current.hasOlder).toBe(true);

    await act(async () => void (await result.current.loadOlder()));
    expect(result.current.messages.map((m) => m.id)).toEqual(ids.slice(30));
    await act(async () => void (await result.current.loadOlder()));
    expect(result.current.messages.map((m) => m.id)).toEqual(ids);
    expect(result.current.hasOlder).toBe(false);
    expect(await result.current.loadOlder()).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(onAnswer).not.toHaveBeenCalled();
    unmount();
  });

  it('stops when the handler answers with the newest page again', async () => {
    const { fetch } = await longThread(130);
    // A handler older than sdk 0.10.0 does not know `cursor`.
    const old = ((u: string, init?: RequestInit) => fetch(u.replace(/\?cursor=.*/, ''), init)) as typeof globalThis.fetch;
    const { result, unmount } = renderHook(() => useHumaChat({ api: API, fetch: old, threadId: 'T_long' }));
    await waitFor(() => expect(result.current.hasOlder).toBe(true));
    let added = true;
    await act(async () => void (added = await result.current.loadOlder()));
    expect(added).toBe(false);
    expect(result.current.hasOlder).toBe(false);
    expect(result.current.messages).toHaveLength(100);
    unmount();
  });
});

it('puts an album in order when a page ended inside it', () => {
  const line = (id: string, index: number | null): HumaChatMessage => ({
    id, role: 'user', content: '', createdAt: '', answers: [], systemLine: null, stopped: false, pending: false,
    album: index === null ? null : { id: 'a0', index, size: 3 },
  });
  const merged = prependOlder([line('a1', 1), line('new', null)], [line('old', null), line('a2', 2), line('a0', 0)]);
  expect(merged.map((m) => m.id)).toEqual(['old', 'a0', 'a1', 'a2', 'new']);
});

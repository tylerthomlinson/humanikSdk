/**
 * useHumaThreads against the real route handler with a fake HumaChat behind it (spec 6.2).
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useHumaThreads } from './useHumaThreads.js';
import { API, realRouteHandler } from './testing/realRouteHandler.js';

describe('useHumaThreads', () => {
  it('lists, creates, renames and archives the user’s threads', async () => {
    const s = realRouteHandler();
    s.platform.seedThread('T_old');
    await s.ownership.add('user_1', { id: 'T_old', title: 'Earlier', createdAt: '2026-12-14T09:00:00.000Z' });
    // Someone else's thread never shows.
    await s.ownership.add('user_2', { id: 'T_theirs', title: 'Theirs', createdAt: '2026-12-14T09:00:00.000Z' });

    const { result } = renderHook(() => useHumaThreads({ api: API, fetch: s.fetch }));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.threads.map((t) => t.id)).toEqual(['T_old']);

    const made = await act(() => result.current.create({ title: 'Billing' }));
    expect(made).toMatchObject({ title: 'Billing', status: 'idle' });
    expect(result.current.threads.map((t) => t.title)).toEqual(['Billing', 'Earlier']);

    const renamed = await act(() => result.current.rename('T_old', 'Orders'));
    expect(renamed).toMatchObject({ id: 'T_old', title: 'Orders' });
    expect(result.current.threads.find((t) => t.id === 'T_old')!.title).toBe('Orders');

    expect(await act(() => result.current.archive('T_old'))).toBe(true);
    expect(result.current.threads.map((t) => t.id)).toEqual([made!.id]);
    expect(s.platform.threads.get('T_old')!.archived).toBe(true);

    await act(() => result.current.refresh());
    expect(result.current.threads.map((t) => t.id)).toEqual([made!.id]);
  });

  it('does not load while disabled', async () => {
    const s = realRouteHandler();
    const { result, rerender } = renderHook((p: { enabled: boolean }) => useHumaThreads({ api: API, fetch: s.fetch, enabled: p.enabled }), {
      initialProps: { enabled: false },
    });
    expect(result.current.status).toBe('idle');
    expect(s.calls).toHaveLength(0);
    rerender({ enabled: true });
    await waitFor(() => expect(s.calls).toHaveLength(1));
  });

  it('surfaces 401 and 404 as typed errors', async () => {
    const s = realRouteHandler({ user: () => null });
    const { result } = renderHook(() => useHumaThreads({ api: API, fetch: s.fetch }));
    await waitFor(() => expect(result.current.error?.code).toBe('unauthorized'));

    const t = realRouteHandler();
    const { result: r2 } = renderHook(() => useHumaThreads({ api: API, fetch: t.fetch }));
    await waitFor(() => expect(r2.current.status).toBe('idle'));
    expect(await act(() => r2.current.archive('T_not_mine'))).toBe(false);
    expect(r2.current.error).toMatchObject({ code: 'not_found', status: 404 });
  });

  it('sends the caller’s headers, from a function each time', async () => {
    const s = realRouteHandler();
    const seen: string[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push((init?.headers as Record<string, string>).authorization ?? '');
      return s.fetch(input, init);
    }) as typeof globalThis.fetch;
    let n = 0;
    const { result } = renderHook(() =>
      useHumaThreads({ api: API, fetch, headers: async () => ({ authorization: `Bearer t${++n}` }) }),
    );
    await waitFor(() => expect(result.current.status).toBe('idle'));
    await act(() => result.current.refresh());
    expect(seen).toEqual(['Bearer t1', 'Bearer t2']);
  });

  it('shows a thread the huma is working in, and goes idle by itself when the work ends', async () => {
    const s = realRouteHandler();
    s.platform.seedThread('T_busy');
    s.platform.seedThread('T_quiet');
    await s.ownership.add('user_1', { id: 'T_busy', title: 'Busy', createdAt: '2026-12-14T09:00:00.000Z' });
    await s.ownership.add('user_1', { id: 'T_quiet', title: 'Quiet', createdAt: '2026-12-13T09:00:00.000Z' });
    s.platform.startWork('T_busy'); // started by a schedule, not by this user

    const { result } = renderHook(() => useHumaThreads({ api: API, fetch: s.fetch, statusInterval: 30 }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(Object.fromEntries(result.current.threads.map((t) => [t.id, t.status]))).toEqual({ T_busy: 'working', T_quiet: 'idle' });

    s.platform.answer('T_busy');
    await waitFor(() => expect(result.current.threads.find((t) => t.id === 'T_busy')!.status).toBe('idle'));
    expect(result.current.status).toBe('idle');
  });

  it('notices work that starts while every thread is idle, but not while the tab is hidden', async () => {
    const s = realRouteHandler();
    s.platform.seedThread('T_a');
    await s.ownership.add('user_1', { id: 'T_a', title: 'A', createdAt: '2026-12-14T09:00:00.000Z' });
    const { result } = renderHook(() => useHumaThreads({ api: API, fetch: s.fetch, statusInterval: 30, idleInterval: 40 }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.threads[0]!.status).toBe('idle');

    s.platform.startWork('T_a'); // the sales loop starts, nobody on this page asked
    await waitFor(() => expect(result.current.threads[0]!.status).toBe('working'));
    s.platform.answer('T_a');
    await waitFor(() => expect(result.current.threads[0]!.status).toBe('idle'));

    // Hidden tab: no reads.
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    const before = s.calls.length;
    s.platform.startWork('T_a');
    await new Promise((r) => setTimeout(r, 150));
    expect(s.calls.length).toBe(before);
    expect(result.current.threads[0]!.status).toBe('idle');

    // Shown again: one read at once.
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(result.current.threads[0]!.status).toBe('working'));
    visibility.mockRestore();
  });

  it('makes no idle reads when idleInterval is 0', async () => {
    const s = realRouteHandler();
    s.platform.seedThread('T_a');
    await s.ownership.add('user_1', { id: 'T_a', title: 'A', createdAt: '2026-12-14T09:00:00.000Z' });
    const { result } = renderHook(() => useHumaThreads({ api: API, fetch: s.fetch, idleInterval: 0 }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    const before = s.calls.length;
    await new Promise((r) => setTimeout(r, 100));
    expect(s.calls.length).toBe(before);
  });
});

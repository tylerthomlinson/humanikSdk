/**
 * `useHumaThreads` (spec 6.2): the signed-in user's threads, newest activity first, with
 * create, rename, archive and refresh, over the route handler's thread routes.
 *
 *   const { threads, create, rename, archive, refresh, status, error } = useHumaThreads({ api: '/api/huma' });
 *
 * Each thread's `status` is live (the handler reads it from HumaChat, since sdk 0.6.0), so a huma
 * working in a thread shows in the list whoever started the work. The list is read again quietly
 * while the hook is mounted: every `statusInterval` ms while any thread is not idle, and every
 * `idleInterval` ms while all are, so work a schedule or another caller starts shows too. No check
 * runs while the browser tab is hidden; one runs at once when it is shown again. The calls never
 * reject: a failure sets `error` and the call resolves to null or false.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { humaRouteHttp, isAbort } from './transport/humaRouteHttp.js';
import { HumaRouteError, type ThreadView, type UseHumaThreadsOptions, type UseHumaThreadsResult } from './types.js';

const DEFAULT_STATUS_INTERVAL_MS = 10_000;
const DEFAULT_IDLE_INTERVAL_MS = 60_000;

const tabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

export function useHumaThreads(options: UseHumaThreadsOptions): UseHumaThreadsResult {
  const optsRef = useRef(options);
  optsRef.current = options;
  const routes = useMemo(() => humaRouteHttp(() => optsRef.current), []);
  const enabled = options.enabled ?? true;

  const [threads, setThreads] = useState<ThreadView[]>([]);
  const [status, setStatus] = useState<'loading' | 'idle'>(enabled ? 'loading' : 'idle');
  const [error, setError] = useState<HumaRouteError | null>(null);
  const loads = useRef<AbortController | null>(null);

  const fail = useCallback((err: unknown) => {
    const e =
      err instanceof HumaRouteError
        ? err
        : new HumaRouteError({ code: 'network_error', message: 'The chat server could not be reached.', status: 0 });
    setError(e);
  }, []);

  const refresh = useCallback(async () => {
    loads.current?.abort();
    const ac = new AbortController();
    loads.current = ac;
    setStatus('loading');
    try {
      const list = await routes.listThreads(ac.signal);
      if (ac.signal.aborted) return;
      setThreads(list);
      setError(null);
    } catch (err) {
      if (isAbort(err, ac.signal)) return;
      fail(err);
    } finally {
      if (loads.current === ac) {
        loads.current = null;
        setStatus('idle');
      }
    }
  }, [routes, fail]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return () => loads.current?.abort();
  }, [enabled, refresh]);

  // Read the list again quietly while mounted: fast while a huma works in any listed thread, slow
  // while all are idle (to notice work nobody here started). Never while the tab is hidden.
  const statusInterval = options.statusInterval ?? DEFAULT_STATUS_INTERVAL_MS;
  const idleInterval = options.idleInterval ?? DEFAULT_IDLE_INTERVAL_MS;
  const [retries, setRetries] = useState(0);
  const [hidden, setHidden] = useState(tabHidden);
  const cameBack = useRef(false);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onChange = () => {
      const now = tabHidden();
      if (!now) cameBack.current = true;
      setHidden(now);
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  useEffect(() => {
    const busy = threads.some((t) => t.status !== 'idle');
    const every = busy ? statusInterval : idleInterval;
    if (!enabled || hidden || every <= 0) return;
    // Back on the tab: check at once, it may have been hidden for a long time.
    const wait = cameBack.current ? 0 : every;
    cameBack.current = false;
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const list = await routes.listThreads(ac.signal);
        if (!ac.signal.aborted && loads.current === null) setThreads(list);
      } catch {
        // A missed check: try again after the same wait (the list did not change, so bump a counter).
        if (!ac.signal.aborted) setRetries((n) => n + 1);
      }
    }, wait);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [enabled, hidden, statusInterval, idleInterval, threads, routes, retries]);

  const create = useCallback(
    async (opts: { title?: string } = {}): Promise<ThreadView | null> => {
      try {
        const thread = await routes.createThread(opts.title);
        setThreads((list) => [thread, ...list.filter((t) => t.id !== thread.id)]);
        return thread;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [routes, fail],
  );

  const rename = useCallback(
    async (threadId: string, title: string): Promise<ThreadView | null> => {
      try {
        const thread = await routes.renameThread(threadId, title);
        setThreads((list) => list.map((t) => (t.id === threadId ? thread : t)));
        return thread;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [routes, fail],
  );

  const archive = useCallback(
    async (threadId: string): Promise<boolean> => {
      try {
        await routes.archiveThread(threadId);
        setThreads((list) => list.filter((t) => t.id !== threadId));
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    [routes, fail],
  );

  return { threads, create, rename, archive, refresh, status, error };
}

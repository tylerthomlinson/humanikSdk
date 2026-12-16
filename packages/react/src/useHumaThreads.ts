/**
 * `useHumaThreads` (spec 6.2): the signed-in user's threads, newest activity first, with
 * create, rename, archive and refresh, over the route handler's thread routes.
 *
 *   const { threads, create, rename, archive, refresh, status, error } = useHumaThreads({ api: '/api/huma' });
 *
 * The list comes from the handler's ownership store, so every `status` in it is `idle`; a
 * thread's live status is `useHumaChat`'s business. The calls never reject: a failure sets
 * `error` and the call resolves to null or false.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { humaRouteHttp, isAbort } from './transport/humaRouteHttp.js';
import { HumaRouteError, type ThreadView, type UseHumaThreadsOptions, type UseHumaThreadsResult } from './types.js';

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

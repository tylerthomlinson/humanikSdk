/**
 * `useQuery(name, input?, options?)` (spec `dataHooks.md` section 4): one named query's rows from
 * the app's data handler. Made by `createDataHooks`, which binds it to one cache and one route.
 *
 *   const orders = useQuery('myOrders', { status: 'open' });   // { data, rows, status, isFetching, error, refetch }
 *
 * Every mount loads fresh; a cached answer shows meanwhile. Two components asking the same name
 * and input share one request.
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { UseQueryOptions, UseQueryResult } from './dataTypes.js';
import { IDLE, QueryCache } from './services/queryCache.js';
import type { DataRoutes } from './transport/dataRouteHttp.js';

const noSubscribe = () => () => {};

export function makeUseQuery(cache: QueryCache, routes: DataRoutes) {
  return function useQuery(name: string, input?: unknown, options: UseQueryOptions = {}): UseQueryResult<unknown> {
    const enabled = options.enabled ?? true;
    const key = enabled ? QueryCache.key(name, input) : null;

    // The input that made this key. Same key = same input, so reading it later is safe.
    const inputRef = useRef(input);
    inputRef.current = input;
    const load = useCallback(() => routes.query(name, inputRef.current), [name, key]);

    const subscribe = useCallback(
      (listener: () => void) => (key ? cache.subscribe(key, name, load, listener) : noSubscribe()),
      [key, name, load],
    );
    const getState = useCallback(() => (key ? cache.state(key) : IDLE), [key]);
    const state = useSyncExternalStore(subscribe, getState, getState);

    useEffect(() => {
      if (key) void cache.fetch(key, name, load);
    }, [key, name, load]);

    const every = options.refetchInterval;
    useEffect(() => {
      if (!key || !every || every <= 0) return;
      const t = setInterval(() => void cache.fetch(key, name, load), every);
      return () => clearInterval(t);
    }, [key, name, load, every]);

    const refetch = useCallback(async () => {
      if (key) await cache.fetch(key, name, load);
    }, [key, name, load]);

    return useMemo(
      () => ({
        data: state.data,
        rows: state.data?.rows ?? [],
        status: state.status,
        isFetching: state.isFetching,
        error: state.error,
        refetch,
      }),
      [state, refetch],
    );
  };
}

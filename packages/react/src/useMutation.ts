/**
 * `useMutation(name, options?)` (spec `dataHooks.md` section 4): run a named mutation on the
 * app's data handler. Never retried: a change that may have reached the server is not sent twice.
 *
 *   const cancel = useMutation('cancelOrder', { invalidates: ['myOrders'] });
 *   await cancel.mutate({ id });   // the answer, or null with cancel.error set
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataRouteError, type MutationStatus, type UseMutationOptions, type UseMutationResult } from './dataTypes.js';
import type { QueryCache } from './services/queryCache.js';
import type { DataRoutes } from './transport/dataRouteHttp.js';

export function makeUseMutation(cache: QueryCache, routes: DataRoutes) {
  return function useMutation(name: string, options: UseMutationOptions<unknown> = {}): UseMutationResult<unknown, unknown> {
    const optsRef = useRef(options);
    optsRef.current = options;
    const [status, setStatus] = useState<MutationStatus>('idle');
    const [data, setData] = useState<unknown>(undefined);
    const [error, setError] = useState<DataRouteError | null>(null);
    const mounted = useRef(true);
    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
      };
    }, []);

    const mutate = useCallback(
      async (input?: unknown) => {
        setStatus('running');
        setError(null);
        try {
          const out = await routes.mutate(name, input);
          if (mounted.current) {
            setData(out);
            setStatus('success');
          }
          const { invalidates, onSuccess } = optsRef.current;
          if (invalidates && invalidates.length > 0) cache.invalidate(invalidates);
          onSuccess?.(out);
          return out;
        } catch (err) {
          const e =
            err instanceof DataRouteError
              ? err
              : new DataRouteError({ code: 'network_error', message: 'The data server could not be reached.', status: 0 });
          if (mounted.current) {
            setError(e);
            setStatus('error');
          }
          return null;
        }
      },
      [name],
    );

    const reset = useCallback(() => {
      setStatus('idle');
      setData(undefined);
      setError(null);
    }, []);

    return useMemo(() => ({ mutate, status, data, error, reset }), [mutate, status, data, error, reset]);
  };
}

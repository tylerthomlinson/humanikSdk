/**
 * Older history, a page at a time, for `useHumaChat` and `useHumaGroup`: `hasOlder`, `loadingOlder`
 * and `loadOlder()`. The hook that uses it says how to read a page and how to add one.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbort } from '../transport/humaRouteHttp.js';

interface Turn {
  cursor: string | null;
  abort: AbortController;
  loading: boolean;
}

export interface OlderPagesOptions<V> {
  read: (cursor: string, signal: AbortSignal) => Promise<{ messages: V[]; nextCursor?: string | null }>;
  /** Puts the lines at the top. Returns how many were not on screen yet. */
  add: (older: V[]) => number;
  fail: (err: unknown) => void;
}

export function useOlderPages<V>(options: OlderPagesOptions<V>) {
  const optsRef = useRef(options);
  optsRef.current = options;
  const turn = useRef<Turn>({ cursor: null, abort: new AbortController(), loading: false });
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  /** Another thread, or the first page of one: `cursor` is where its older lines start. */
  const resetOlder = useCallback((cursor: string | null) => {
    turn.current.abort.abort();
    turn.current = { cursor, abort: new AbortController(), loading: false };
    setHasOlder(cursor !== null);
    setLoadingOlder(false);
  }, []);

  const loadOlder = useCallback(async (): Promise<boolean> => {
    const t = turn.current;
    if (t.cursor === null || t.loading) return false;
    t.loading = true;
    setLoadingOlder(true);
    try {
      const page = await optsRef.current.read(t.cursor, t.abort.signal);
      if (turn.current !== t) return false;
      const added = optsRef.current.add(page.messages);
      // Nothing new: a handler older than sdk 0.10.0, or a cursor whose message is gone, answers with
      // the newest page. Stop there, or the same page would be read for ever.
      t.cursor = added > 0 ? (page.nextCursor ?? null) : null;
      setHasOlder(t.cursor !== null);
      return added > 0;
    } catch (err) {
      if (turn.current === t && !isAbort(err, t.abort.signal)) optsRef.current.fail(err);
      return false;
    } finally {
      if (turn.current === t) {
        t.loading = false;
        setLoadingOlder(false);
      }
    }
  }, []);

  useEffect(() => () => turn.current.abort.abort(), []);

  return { hasOlder, loadingOlder, loadOlder, resetOlder };
}

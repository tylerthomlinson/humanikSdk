/**
 * Whether the browser tab is hidden, for the hooks that read on a timer (they skip reads while it
 * is), and the one way a thrown value becomes a HumaRouteError.
 */

import { useEffect, useState } from 'react';
import { HumaRouteError } from '../types.js';

export const tabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

export function useTabHidden(): boolean {
  const [hidden, setHidden] = useState(tabHidden);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onChange = () => setHidden(tabHidden());
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return hidden;
}

/** Resolves when the tab is shown (at once if it is), or when `signal` fires. */
export function whenShown(signal: AbortSignal): Promise<void> {
  if (!tabHidden() || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      if (tabHidden() && !signal.aborted) return;
      document.removeEventListener('visibilitychange', done);
      signal.removeEventListener('abort', done);
      resolve();
    };
    document.addEventListener('visibilitychange', done);
    signal.addEventListener('abort', done, { once: true });
  });
}

export function asRouteError(err: unknown): HumaRouteError {
  if (err instanceof HumaRouteError) return err;
  return new HumaRouteError({
    code: 'network_error',
    message: err instanceof Error ? err.message : 'The chat server could not be reached.',
    status: 0,
  });
}

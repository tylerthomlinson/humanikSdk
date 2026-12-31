/**
 * Rate limits for the route handler (spec section 5.3). `hit` returns `null` when the call is
 * allowed, or the whole number of seconds to wait before the next one. A call that is refused
 * does not extend the window.
 */

export interface RateLimiter {
  hit(key: string, limit: number, windowSeconds: number): Promise<number | null>;
}

const STALE_SWEEP_AT = 10_000;

function productionWarning() {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  if (g.process?.env?.NODE_ENV === 'production') {
    console.warn(
      '[@humanikio/sdk/server] memoryLimiter() keeps counts in process memory, so limits are per process; use a shared limiter in production.',
    );
  }
}

/** Sliding window in process memory: for development. */
export function memoryLimiter(): RateLimiter {
  productionWarning();
  const hits = new Map<string, number[]>();
  // Each key's own window, for the sweep: a minute's window must not clear a day's count.
  const windows = new Map<string, number>();

  return {
    async hit(key, limit, windowSeconds) {
      const now = Date.now();
      const windowMs = windowSeconds * 1000;
      windows.set(key, windowMs);
      const recent = (hits.get(key) ?? []).filter((at) => at > now - windowMs);

      if (recent.length >= limit) {
        hits.set(key, recent);
        return Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000));
      }
      recent.push(now);
      hits.set(key, recent);

      if (hits.size > STALE_SWEEP_AT) {
        for (const [k, list] of hits) {
          const newest = list[list.length - 1];
          if (newest === undefined || newest <= now - (windows.get(k) ?? windowMs)) {
            hits.delete(k);
            windows.delete(k);
          }
        }
      }
      return null;
    },
  };
}

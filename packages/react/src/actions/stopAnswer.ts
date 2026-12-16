/**
 * Stops the huma's answer in one thread: `POST /threads/:id/stop`. The handler already retries
 * HumaChat's "not started yet" for about 5 s; when it still answers `409 run_not_started`, this
 * tries again every second, up to 5 more times. Stopping twice is safe, so retrying is too.
 */

import { HumaRouteError } from '../types.js';
import type { HumaRoutes } from '../transport/humaRouteHttp.js';
import { sleep } from '../services/longPollLoop.js';

export interface StopTiming {
  intervalMs: number;
  tries: number;
}

const DEFAULT_TIMING: StopTiming = { intervalMs: 1_000, tries: 6 };

export async function stopAnswer(
  routes: HumaRoutes,
  threadId: string,
  signal?: AbortSignal,
  timing: StopTiming = DEFAULT_TIMING,
): Promise<{ stopped: boolean }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await routes.stop(threadId, signal);
    } catch (err) {
      const notStarted = err instanceof HumaRouteError && err.code === 'run_not_started';
      if (!notStarted || attempt >= timing.tries || signal?.aborted) throw err;
      await sleep(timing.intervalMs, signal);
    }
  }
}

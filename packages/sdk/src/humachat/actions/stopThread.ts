/**
 * Stops the huma's work in one thread (apps.mdx step 8). A `409` in the first moment after a
 * send means the work is about to start; by default it is tried again every 500 ms for up to
 * 5 s. A `400` means nothing is running.
 */

import { BadRequestError, ConflictError, RunNotStartedYetError } from '../../errors/apiErrors.js';
import { sleep } from '../../transport/humanikApiHttp.js';
import type { RequestOptions, StopResult } from '../../types.js';
import { threadPath, type DirectMessageContext } from '../humachatApiShapes.js';

export interface StopOptions extends RequestOptions {
  /** Try again while the work has not started yet. Default true. */
  retryNotStarted?: boolean;
  /**
   * Group chats: which huma to stop (its id, as in `thread.workingBy`). Needed when more than one
   * huma works in the thread; without it that answers `nothing_running`. Since 0.7.0.
   */
  humaId?: string;
}

export interface StopTiming {
  intervalMs: number;
  maxWaitMs: number;
}

const DEFAULT_TIMING: StopTiming = { intervalMs: 500, maxWaitMs: 5_000 };

export async function stopThread(
  ctx: DirectMessageContext,
  threadId: string,
  opts: StopOptions = {},
  timing: StopTiming = DEFAULT_TIMING,
): Promise<StopResult> {
  const giveUpAt = Date.now() + timing.maxWaitMs;

  for (;;) {
    try {
      const res = await ctx.http.request<{ runId?: string; cancelled?: boolean }>({
        method: 'POST',
        path: threadPath(ctx, threadId, '/cancel'),
        body: { workspaceId: ctx.workspaceId, ...(opts.humaId ? { officeId: opts.humaId } : {}) },
        retry: 'safe',
        signal: opts.signal,
        requestId: opts.requestId,
        timeout: opts.timeout,
      });
      return { stopped: true, runId: res.runId ?? null };
    } catch (err) {
      if (err instanceof BadRequestError) return { stopped: false, reason: 'nothing_running' };
      if (!(err instanceof ConflictError)) throw err;
      const notStarted = new RunNotStartedYetError({
        status: err.status,
        error: err.error,
        message: err.message,
        requestId: err.requestId,
        body: err.body,
        headers: err.headers,
      });
      if (opts.retryNotStarted === false || Date.now() + timing.intervalMs > giveUpAt) throw notStarted;
      await sleep(timing.intervalMs, opts.signal);
    }
  }
}

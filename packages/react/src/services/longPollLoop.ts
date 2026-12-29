/**
 * Waits for answers: `GET /threads/:id/messages?after=<id>&wait=<s>` again and again, moving
 * `after` to the newest line seen, until no sent message is waiting any more. Never resends.
 *
 * - `timedOut` → ask again the same way.
 * - A dropped connection, a 5xx or a reply that is not the handler's JSON → wait (1 s, doubling
 *   to 15 s) and ask again from the same place. A 429 waits its `retryAfter`.
 * - 410 → the line to start after was deleted (the chat was cleared): read the thread as it is now and
 *   go on from its newest line.
 * - 400, 401, 403, 404 → stop and throw: asking again would get the same answer.
 * - The signal fires (unmount, thread change) → return quietly.
 */

import { HumaRouteError, type MessageView } from '../types.js';
import { isAbort, type HumaRoutes } from '../transport/humaRouteHttp.js';

export interface LongPollArgs {
  routes: HumaRoutes;
  threadId: string;
  /** The line to start after: a message id in this thread. */
  after: string;
  /** Seconds each poll asks the server to hold. */
  wait: number;
  signal: AbortSignal;
  /** How many sent messages still wait for an answer; the loop ends at 0. */
  waiting: () => number;
  /** Epoch ms after which the wait gives up with `answer_timeout`. Read each turn (a new send moves it). */
  deadline: () => number;
  /** Awaited before each poll, for example until the tab is shown. */
  before?: () => Promise<void>;
  /** The line to start after is gone: the chat was cleared. The lines it has now follow in `onMessages`. */
  onCleared?: () => void;
  /** New lines, oldest first. The caller merges them and settles what they answer. */
  onMessages: (messages: MessageView[]) => void;
}

const FIRST_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 15_000;
const STOP_STATUSES = new Set([400, 401, 403, 404]);

export async function longPollLoop(args: LongPollArgs): Promise<void> {
  /** Null after a 410: the thread is read whole, until it has a line to go on from. */
  let after: string | null = args.after;
  let backoff = FIRST_BACKOFF_MS;
  /** The last poll answered 410. A second one in a row waits first, so the two reads cannot spin. */
  let gone = false;

  while (!args.signal.aborted && args.waiting() > 0) {
    if (Date.now() > args.deadline()) {
      throw new HumaRouteError({ code: 'answer_timeout', message: 'No answer arrived in time.', status: 0 });
    }
    if (args.before) await args.before();
    if (args.signal.aborted) return;
    let result: { messages: MessageView[]; timedOut: boolean };
    try {
      result =
        after === null
          ? { messages: (await args.routes.history(args.threadId, args.signal)).messages, timedOut: false }
          : await args.routes.poll(args.threadId, after, args.wait, args.signal);
      if (after !== null) {
        backoff = FIRST_BACKOFF_MS;
        gone = false;
      }
    } catch (err) {
      if (isAbort(err, args.signal)) return;
      if (err instanceof HumaRouteError && err.status === 410 && after !== null) {
        after = null;
        args.onCleared?.();
        if (gone) {
          await sleep(backoff, args.signal);
          backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
        }
        gone = true;
        continue;
      }
      if (err instanceof HumaRouteError && STOP_STATUSES.has(err.status)) throw err;
      const delay = err instanceof HumaRouteError && err.retryAfter !== null ? err.retryAfter * 1000 : backoff;
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      await sleep(delay, args.signal);
      continue;
    }
    if (args.signal.aborted) return;
    const newest = result.messages[result.messages.length - 1];
    if (newest) {
      after = newest.id;
      args.onMessages(result.messages);
    } else if (after === null) {
      await sleep(backoff, args.signal);
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    }
  }
}

/** Resolves after `ms`, or at once when `signal` fires. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

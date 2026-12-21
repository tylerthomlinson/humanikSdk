/**
 * Waits for the huma's answer to one message (apps.mdx step 5, spec section 4.4): long-poll
 * with `after`, call again on `timedOut`, move `after` to the newest message seen, and match on
 * `answers`, never on position. Ends at the caller's time limit.
 */

import { AnswerTimeoutError } from '../../errors/apiErrors.js';
import type { Answer, Message, PollResult } from '../../types.js';

/** Two hours: the longest a huma's run can last on the platform. A shorter wait gave up on answers still coming. */
export const DEFAULT_ANSWER_TIMEOUT_MS = 2 * 60 * 60_000;
const MAX_WAIT_SECONDS = 50;

export type PollFn = (args: { after: string; wait: number; signal?: AbortSignal }) => Promise<PollResult>;

export async function waitForAnswer(
  poll: PollFn,
  args: { threadId: string; messageId: string; timeout?: number; signal?: AbortSignal },
): Promise<Answer> {
  const timeoutMs = args.timeout ?? DEFAULT_ANSWER_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  let after = args.messageId;

  for (;;) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) throw new AnswerTimeoutError(args.threadId, args.messageId, timeoutMs);
    const wait = Math.max(1, Math.min(MAX_WAIT_SECONDS, Math.ceil(remainingMs / 1000)));

    const { messages } = await poll({ after, wait, signal: args.signal });
    for (const m of messages) {
      const answer = answerFor(m, args.messageId);
      if (answer) return answer;
    }
    const newest = messages[messages.length - 1];
    if (newest) after = newest.id;
  }
}

/** The outcome when `m` settles `messageId`, otherwise null. */
export function answerFor(m: Message, messageId: string): Answer | null {
  if (m.from !== 'huma') return null;

  if (m.answers.includes(messageId)) {
    if (m.systemLine?.kind === 'run_failed') return { outcome: 'failed', message: m, code: m.systemLine.code };
    if (m.systemLine?.kind === 'run_not_started') return { outcome: 'not_started', message: m, code: m.systemLine.code };
    if (m.stopped) return { outcome: 'stopped', message: m };
    return { outcome: 'answered', message: m };
  }

  // A run_not_started line carries no replyTo today (todo humachat-apps-doc-gaps.md item 3).
  // Until it does, one that arrives in the thread after the message is taken to be about it.
  // Exact when one message waits at a time per thread, as @humanikio/sdk/server enforces.
  if (m.systemLine?.kind === 'run_not_started' && m.answers.length === 0) {
    return { outcome: 'not_started', message: m, code: m.systemLine.code };
  }
  return null;
}

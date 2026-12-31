/**
 * The daily limit on empty threads and new groups (`limits.createsPerDay`, since 0.10.0). A thread
 * made by its first message is not counted: the send limits cover it, so this never stops a message.
 *
 * It protects an app from its own users. It cannot protect HumaChat: whoever holds the service
 * account key can call the API without this handler.
 */

import { failResponse } from '../services/jsonResponses.js';
import type { RateLimiter } from './memoryLimiter.js';

/** The refusal, or null when the user may make one more today. */
export async function createCap(ctx: { userId: string; limiter: RateLimiter; limits: { createsPerDay: number } }): Promise<Response | null> {
  const day = new Date().toISOString().slice(0, 10);
  const retryAfter = await ctx.limiter.hit(`${ctx.userId}:creates:${day}`, ctx.limits.createsPerDay, 86_400);
  return retryAfter === null ? null : failResponse(429, 'create_cap', 'The daily limit on new chats is reached.', { retryAfter });
}

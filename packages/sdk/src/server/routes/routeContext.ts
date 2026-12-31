/**
 * What the route handlers in this folder share. `dm` is lazy: the HumaChat direct message is
 * opened only by routes that call the platform. An empty thread list makes no HumaChat call.
 */

import type { DirectMessage } from '../../humachat/directMessage.js';
import type { WhenBusy } from '../humaChatHandler.js';
import type { RateLimiter } from '../concurrency/memoryLimiter.js';
import type { OwnershipStore } from '../store/ownershipStore.js';

export interface RouteLimits {
  /** Characters per message. */
  maxChars: number;
  /** Messages per user per minute. */
  perMinute: number;
  /** Messages per user per UTC day. */
  perDay: number;
  /** Empty threads and new groups per user per UTC day. */
  createsPerDay: number;
}

export interface RouteContext {
  request: Request;
  userId: string;
  humaId: string;
  /** The app's direct message with the huma; opened on first use. */
  dm: () => Promise<DirectMessage>;
  /** The client's disconnect signal, forwarded to every HumaChat call in the request. */
  signal: AbortSignal;
  ownership: OwnershipStore;
  limiter: RateLimiter;
  limits: RouteLimits;
  whenBusy: WhenBusy;
  context: (req: Request, body: unknown) => Promise<string | null>;
  /** Seconds a long-poll is held. Clamped to 1-50. */
  maxWait: number;
}

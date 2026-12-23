/**
 * What the group routes share (createHumaGroupHandler, since 0.7.0). The user is already checked
 * to be in the group before a route that names one runs.
 */

import type { Humanik } from '../../humanikClient.js';
import type { RateLimiter } from '../concurrency/memoryLimiter.js';
import type { GroupStore } from '../store/groupStore.js';
import type { RouteLimits } from './routeContext.js';
import type { HumaOption } from './groupRoutes.js';

export type Unmentioned = 'nobody' | 'all';

export interface GroupRouteContext {
  request: Request;
  userId: string;
  client: Humanik;
  /** The client's disconnect signal, forwarded to every HumaChat call in the request. */
  signal: AbortSignal;
  groups: GroupStore;
  /** The humi users may add, with names. */
  humas: HumaOption[];
  allowedHuma: (humaId: string) => boolean;
  limiter: RateLimiter;
  limits: RouteLimits;
  /** Who a message with no mentions wakes. */
  unmentioned: Unmentioned;
  /** The user's name on their messages, shown to the humi and the group's other users. */
  author: (req: Request) => Promise<string>;
  context: (req: Request, body: unknown) => Promise<string | null>;
  /** Seconds a long-poll is held. Clamped to 1-50. */
  maxWait: number;
}

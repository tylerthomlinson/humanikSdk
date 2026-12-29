/**
 * The answer to an error thrown inside a route, shared by createHumaChatHandler and
 * createHumaGroupHandler (spec section 5.2).
 */

import {
  APIError,
  APIUserAbortError,
  BadRequestError,
  HumanikError,
  NotFoundError,
  RateLimitError,
  RunNotStartedYetError,
} from '../../errors/apiErrors.js';
import { failResponse } from './jsonResponses.js';

/**
 * A long-poll whose `after` is no longer in the thread: HumaChat answers 400 with
 * this text, for a chat that was cleared. Any other 400 is an ordinary failure. 410 tells the browser to read the thread again instead of asking the same forever.
 */
export function afterGone(err: unknown): Response | null {
  return err instanceof BadRequestError && err.message.includes('message not found in this chat') ? failResponse(410, 'after_not_found', 'That message is no longer in the thread.') : null;
}

/**
 * The error table in spec section 5.2. HumaChat's own 429 surfaces as rate_limited, its 404 as
 * not_found; a stop that is still too early is run_not_started; everything else from the
 * platform is huma_unavailable. A client abort is not the
 * platform's fault, so it answers invalid_request. Anything else is the developer's code.
 */
export function errorResponse(err: unknown, report: (e: unknown) => void): Response {
  report(err);
  if (err instanceof APIUserAbortError) {
    return failResponse(400, 'invalid_request', 'The request was aborted.');
  }
  if (err instanceof RunNotStartedYetError) {
    // A stop sent in the first moment after a send, still too early after the client's own
    // retries: the browser may try again (spec 5.2), so it is not the platform failing.
    return failResponse(409, 'run_not_started', 'The answer has not started yet. Try stop again in a moment.');
  }
  if (err instanceof APIError) {
    if (err instanceof RateLimitError) {
      return failResponse(429, 'rate_limited', 'HumaChat is rate limiting.', { retryAfter: err.retryAfter ?? null });
    }
    if (err instanceof NotFoundError) return failResponse(404, 'not_found', 'No such thread.');
    return failResponse(502, 'huma_unavailable', 'HumaChat is not available right now.');
  }
  if (err instanceof HumanikError) {
    return failResponse(502, 'huma_unavailable', 'HumaChat is not available right now.');
  }
  return failResponse(500, 'internal_error', 'The handler hit an error.');
}

/**
 * `createHumaChatHandler` (spec section 5): one route that gives each signed-in end user their
 * own HumaChat threads, with limits. Web standard in and out — `handler.handle(request)` works
 * on Node, Bun, Deno and edge runtimes; the adapters in ./adapters add Next.js and Express.
 *
 *   const handler = createHumaChatHandler({ humaId, auth, ownership });
 *   handler.handle(request);
 *
 * An adapter may pass its own request as `handle(request, native)`; `auth` gets it second.
 */

import { Humanik } from '../humanikClient.js';
import type { DirectMessage } from '../humachat/directMessage.js';
import {
  APIError,
  APIUserAbortError,
  HumanikError,
  NotFoundError,
  RateLimitError,
  RunNotStartedYetError,
} from '../errors/apiErrors.js';
import { endUserId, type EndUserAuth } from './auth/endUser.js';
import { memoryLimiter, type RateLimiter } from './concurrency/memoryLimiter.js';
import type { OwnershipStore } from './store/ownershipStore.js';
import type { RouteContext, RouteLimits } from './routes/routeContext.js';
import { createThread, getThread, listThreads, NEW_THREAD_ID, removeThread, renameThread } from './routes/threadRoutes.js';
import { messageHistory, pollMessages, sendMessage, stopAnswer } from './routes/messageRoutes.js';
import { readJsonBody } from './services/jsonBody.js';
import { failResponse } from './services/jsonResponses.js';

export type WhenBusy = 'refuse' | 'queue';

export interface HumaChatHandlerOptions<TNative = unknown> {
  /** The huma these threads talk to. */
  humaId: string;
  /** A ready client; or apiKey / workspaceId / baseURL and the handler builds one (env defaults apply). */
  client?: Humanik;
  apiKey?: string;
  workspaceId?: string;
  baseURL?: string;
  /**
   * The signed-in end user's id; null means not signed in → 401. The second argument is the
   * framework's own request when the adapter has one (Express: its `req`), else undefined.
   */
  auth: EndUserAuth<TNative>;
  /** Who owns which thread. Required: there is no silent default in production. */
  ownership: OwnershipStore;
  limits?: {
    maxChars?: number;
    perMinute?: number;
    perDay?: number;
  };
  /** Defaults to memoryLimiter(). */
  limiter?: RateLimiter;
  /** 'refuse' → 409 run_in_progress. 'queue' → let HumaChat queue it. Default 'refuse'. */
  whenBusy?: WhenBusy;
  /** Prefixed to each message, stripped on the way back. */
  context?: (req: Request, body: unknown) => string | Promise<string | null> | null;
  /** Seconds a long-poll is held, 1-50. Default 25. */
  maxWait?: number;
  /** For logging; never changes the response. */
  onError?: (err: unknown, req: Request) => void;
}

export interface HumaChatHandler<TNative = unknown> {
  /** `native` is passed to `auth` as its second argument; adapters fill it in. */
  handle(request: Request, native?: TNative): Promise<Response>;
}

// maxChars stays well under hos-api's 1 MB request limit, so a long pasted prompt goes through.
// The rate limits keep a public chat box from running up the account; raise them for staff apps.
const DEFAULT_LIMITS: RouteLimits = { maxChars: 100_000, perMinute: 30, perDay: 1000 };

export function createHumaChatHandler<TNative = unknown>(
  opts: HumaChatHandlerOptions<TNative>,
): HumaChatHandler<TNative> {
  const limiter = opts.limiter ?? memoryLimiter();
  const whenBusy: WhenBusy = opts.whenBusy ?? 'refuse';
  const limits: RouteLimits = {
    maxChars: opts.limits?.maxChars ?? DEFAULT_LIMITS.maxChars,
    perMinute: opts.limits?.perMinute ?? DEFAULT_LIMITS.perMinute,
    perDay: opts.limits?.perDay ?? DEFAULT_LIMITS.perDay,
  };
  const context = opts.context ?? (async () => null);
  const maxWait = Math.max(1, Math.min(50, Math.round(opts.maxWait ?? 25)));
  let cachedClient: Humanik | null = opts.client ?? null;

  return {
    async handle(request, native) {
      const report = (err: unknown) => {
        try {
          opts.onError?.(err, request);
        } catch {
          // onError must never change the response.
        }
      };

      try {
        const humaId = opts.humaId?.trim() ?? '';
        if (humaId === '') {
          return failResponse(503, 'not_configured', 'humaId is missing.');
        }

        if (!cachedClient) {
          try {
            cachedClient = new Humanik({ apiKey: opts.apiKey, workspaceId: opts.workspaceId, baseURL: opts.baseURL });
          } catch (err) {
            report(err);
            return failResponse(
              503,
              'not_configured',
              'Set HUMANIK_API_KEY and HUMANIK_WORKSPACE_ID, or pass apiKey and workspaceId.',
            );
          }
        }

        const userId = await endUserId(opts.auth, request, native);
        if (userId === null) return failResponse(401, 'unauthorized', 'Sign in first.');

        const url = new URL(request.url);
        const route = matchRoute(request.method, url.pathname);
        if (!route) return failResponse(404, 'not_found', 'No such route.');

        if (route.threadId !== undefined && route.threadId !== NEW_THREAD_ID) {
          if (route.threadId === 'main' || !(await opts.ownership.owns(userId, route.threadId))) {
            // Not this user's thread: the platform is never called for it.
            return failResponse(404, 'not_found', 'Not a thread.');
          }
        }

        const client = cachedClient;
        const ctx: RouteContext = {
          request,
          userId,
          humaId,
          dm: () => client.humachat.openDirectMessage(humaId),
          signal: request.signal,
          ownership: opts.ownership,
          limiter,
          limits,
          whenBusy,
          context: (req, body) => Promise.resolve(context(req, body)),
          maxWait,
        };

        // `await` here on purpose: a bare `return promise` from a route would escape the
        // catch below, and the error table in spec 5.2 would not be answered.
        let response: Response = failResponse(404, 'not_found', 'No such route.');
        switch (route.action) {
          case 'listThreads':
            response = await listThreads(ctx);
            break;
          case 'createThread': {
            const body = await readJsonBody(request);
            if (body.error) return body.error;
            response = await createThread(ctx, body.value);
            break;
          }
          case 'getThread':
            response = await getThread(ctx, route.threadId!);
            break;
          case 'renameThread': {
            const body = await readJsonBody(request);
            if (body.error) return body.error;
            response = await renameThread(ctx, route.threadId!, body.value);
            break;
          }
          case 'removeThread':
            response = await removeThread(ctx, route.threadId!);
            break;
          case 'messageHistory': {
            // `?after` turns the history read into one long-poll; `?wait` without `after`
            // is a poll with no cursor, which cannot work.
            if (url.searchParams.has('after')) {
              response = await pollMessages(ctx, route.threadId!, url.searchParams);
            } else if (url.searchParams.has('wait')) {
              response = failResponse(400, 'invalid_request', 'wait needs the after parameter.');
            } else {
              response = await messageHistory(ctx, route.threadId!);
            }
            break;
          }
          case 'sendMessage': {
            const body = await readJsonBody(request);
            if (body.error) return body.error;
            response = await sendMessage(ctx, route.threadId!, body.value);
            break;
          }
          case 'stopAnswer':
            response = await stopAnswer(ctx, route.threadId!);
            break;
        }
        return response;
      } catch (err) {
        return errorResponse(err, report);
      }
    },
  };
}

/**
 * The subpath under the mount, matched as a suffix so a bare Web handler works when the request
 * URL still carries the mount path. The Next adapter rewrites the URL to the subpath, which
 * keeps a mount whose own segments look like a route unambiguous.
 */
function matchRoute(method: string, pathname: string): { action: RouteAction; threadId?: string } | null {
  const segments = pathname.split('/').filter((s) => s !== '');
  const tail = (n: number) => (segments.length >= n ? segments.slice(-n) : null);

  const three = tail(3);
  if (three && three[0] === 'threads') {
    if (three[2] === 'messages') {
      if (method === 'GET') return { action: 'messageHistory', threadId: three[1] };
      if (method === 'POST') return { action: 'sendMessage', threadId: three[1] };
    }
    if (three[2] === 'stop' && method === 'POST') return { action: 'stopAnswer', threadId: three[1] };
  }
  const two = tail(2);
  if (two && two[0] === 'threads') {
    if (method === 'GET') return { action: 'getThread', threadId: two[1] };
    if (method === 'PATCH') return { action: 'renameThread', threadId: two[1] };
    if (method === 'DELETE') return { action: 'removeThread', threadId: two[1] };
  }
  const one = tail(1);
  if (one && one[0] === 'threads') {
    if (method === 'GET') return { action: 'listThreads' };
    if (method === 'POST') return { action: 'createThread' };
  }
  return null;
}

type RouteAction =
  | 'listThreads'
  | 'createThread'
  | 'getThread'
  | 'renameThread'
  | 'removeThread'
  | 'messageHistory'
  | 'sendMessage'
  | 'stopAnswer';

/**
 * The error table in spec section 5.2. HumaChat's own 429 surfaces as rate_limited, its 404 as
 * not_found; a stop that is still too early is run_not_started; everything else from the
 * platform is huma_unavailable. A client abort is not the
 * platform's fault, so it answers invalid_request. Anything else is the developer's code.
 */
function errorResponse(err: unknown, report: (e: unknown) => void): Response {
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

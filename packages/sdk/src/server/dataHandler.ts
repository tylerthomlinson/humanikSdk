/**
 * `createDataHandler` (spec `dataHooks.md` section 3.2): one route that runs the app's named
 * queries and mutations on a namespace, as the signed-in user. The browser sends a name and an
 * input, never SQL; the key stays here. Web standard in and out, like `createHumaChatHandler`,
 * so `toNextRoute` and `toExpressRouter` mount it the same way.
 *
 *   const handler = createDataHandler({ data, namespaceId, auth });
 *   export const { POST } = toNextRoute(handler);
 */

import { Humanik } from '../humanikClient.js';
import { APIUserAbortError, RateLimitError } from '../errors/apiErrors.js';
import { memoryLimiter, type RateLimiter } from './concurrency/memoryLimiter.js';
import { runMutation, runQuery, type DataRouteContext } from './routes/dataRoutes.js';
import { DataError } from './services/dataError.js';
import { DATA_NAME, type DataDefinition } from './services/defineData.js';
import { plainObject, readJsonBody } from './services/jsonBody.js';
import { failResponse } from './services/jsonResponses.js';

export interface DataHandlerOptions<D extends DataDefinition, User, TNative = unknown> {
  /** From `dataKit().define(...)`. */
  data: D;
  /** The namespace every query's `ns` points at. */
  namespaceId: string;
  /**
   * The signed-in user, or null for "not signed in" (401). It reaches every `run` as `user`.
   * The second argument is the framework's own request when the adapter has one (Express: `req`).
   */
  auth: (request: Request, native: TNative | undefined) => Promise<User | null> | User | null;
  /** A ready client; or apiKey / workspaceId / baseURL and the handler builds one (env defaults apply). */
  client?: Humanik;
  apiKey?: string;
  workspaceId?: string;
  baseURL?: string;
  limits?: {
    /** Requests per user per minute, queries and mutations together. Default 120. */
    perMinute?: number;
  };
  /** Defaults to memoryLimiter(). */
  limiter?: RateLimiter;
  /** What a limit counts by. Default: the user's `id`, or the user itself when it is a string. */
  limitKey?: (user: User) => string;
  /** For logging; never changes the response. Gets every failure, with Humanik's own detail. */
  onError?: (err: unknown, request: Request) => void;
}

export interface DataHandler<TNative = unknown> {
  /** `native` is passed to `auth` as its second argument; adapters fill it in. */
  handle(request: Request, native?: TNative): Promise<Response>;
}

const DEFAULT_PER_MINUTE = 120;

export function createDataHandler<D extends DataDefinition, User, TNative = unknown>(
  opts: DataHandlerOptions<D, User, TNative>,
): DataHandler<TNative> {
  const limiter = opts.limiter ?? memoryLimiter();
  const perMinute = Math.max(1, Math.round(opts.limits?.perMinute ?? DEFAULT_PER_MINUTE));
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
      let kind: 'query' | 'mutation' = 'query';

      try {
        const namespaceId = opts.namespaceId?.trim() ?? '';
        if (namespaceId === '') return failResponse(503, 'not_configured', 'namespaceId is missing.');

        if (!cachedClient) {
          try {
            cachedClient = new Humanik({ apiKey: opts.apiKey, workspaceId: opts.workspaceId, baseURL: opts.baseURL });
          } catch (err) {
            report(err);
            return failResponse(503, 'not_configured', 'Set HUMANIK_API_KEY and HUMANIK_WORKSPACE_ID, or pass apiKey and workspaceId.');
          }
        }

        const user = await opts.auth(request, native);
        if (user === null || user === undefined) return failResponse(401, 'unauthorized', 'Sign in first.');

        const route = matchRoute(request.method, new URL(request.url).pathname);
        if (!route) return failResponse(404, 'not_found', 'No such route.');
        kind = route.kind;
        const def = route.kind === 'query' ? own(opts.data.queries, route.name) : own(opts.data.mutations, route.name);
        if (!def) return failResponse(404, 'not_found', `No ${route.kind} named ${route.name}.`);

        const body = await readJsonBody(request);
        if (body.error) return body.error;
        if (body.value !== null && !plainObject(body.value)) {
          return failResponse(400, 'invalid_request', 'The body must be a JSON object: { "input": ... }.');
        }

        const wait = await limiter.hit(`data:${limitKeyOf(opts.limitKey, user)}`, perMinute, 60);
        if (wait !== null) return failResponse(429, 'rate_limited', 'Too many requests. Try again shortly.', { retryAfter: wait });

        const ctx: DataRouteContext = {
          request,
          user,
          client: cachedClient,
          ns: cachedClient.namespace(namespaceId),
        };
        const input = body.value === null ? undefined : (body.value as { input?: unknown }).input;
        // `await` so a failure in `run` lands in the catch below.
        return route.kind === 'query'
          ? await runQuery(ctx, def as never, input)
          : await runMutation(ctx, def as never, input);
      } catch (err) {
        return errorResponse(err, kind, report);
      }
    },
  };
}

/** `…/query/:name` or `…/mutation/:name`, matched as a suffix like the chat routes. POST only. */
function matchRoute(method: string, pathname: string): { kind: 'query' | 'mutation'; name: string } | null {
  if (method !== 'POST') return null;
  const segments = pathname.split('/').filter((s) => s !== '');
  if (segments.length < 2) return null;
  const [kind, name] = segments.slice(-2) as [string, string];
  if ((kind !== 'query' && kind !== 'mutation') || !DATA_NAME.test(name)) return null;
  return { kind, name };
}

/** Own keys only: `toString` or `__proto__` is never a query. */
function own<T>(group: Record<string, T> | undefined, name: string): T | undefined {
  return group && Object.prototype.hasOwnProperty.call(group, name) ? group[name] : undefined;
}

function limitKeyOf<User>(limitKey: ((user: User) => string) | undefined, user: User): string {
  if (limitKey) return limitKey(user);
  if (typeof user === 'string') return user;
  const id = (user as { id?: unknown }).id;
  if (typeof id === 'string' || typeof id === 'number') return String(id);
  return JSON.stringify(user);
}

/**
 * Spec 3.3. A DataError is the developer's own answer and goes through as written. Humanik's 429
 * is passed on as rate_limited. Everything else, including every other Humanik error, is
 * query_failed / mutation_failed: the statement is the developer's, and its text stays here.
 */
function errorResponse(err: unknown, kind: 'query' | 'mutation', report: (e: unknown) => void): Response {
  report(err);
  if (err instanceof DataError) return failResponse(err.status, err.code, err.message);
  if (err instanceof APIUserAbortError) return failResponse(400, 'invalid_request', 'The request was aborted.');
  if (err instanceof RateLimitError) {
    return failResponse(429, 'rate_limited', 'Too many requests. Try again shortly.', { retryAfter: err.retryAfter ?? null });
  }
  return kind === 'query'
    ? failResponse(500, 'query_failed', 'The query failed.')
    : failResponse(500, 'mutation_failed', 'The change failed.');
}

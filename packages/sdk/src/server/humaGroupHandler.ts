/**
 * `createHumaGroupHandler` (docs/specs/groups.md, since 0.7.0): group chats in your app, each one
 * your users and the humi they pick from your list, over HumaChat group chats. Web standard in and
 * out, like createHumaChatHandler, so the same Next.js and Express adapters mount it.
 *
 *   const handler = createHumaGroupHandler({ humas: [{ id: SALES, name: 'Sales' }], auth, groups });
 *   handler.handle(request);
 *
 * Routes, under the mount:
 *   GET    /humas                                the humi a user may add
 *   GET    /groups                 POST /groups  the user's groups; make one
 *   GET    /groups/:g   PATCH   DELETE           one group with its members; rename; delete
 *   POST   /groups/:g/members                    add a huma { humaId }
 *   DELETE /groups/:g/members/:humaId            take one out
 *   GET    /groups/:g/threads      POST          the group's threads; a new one
 *   GET    /groups/:g/threads/:t   PATCH  DELETE live status; rename; archive
 *   GET    /groups/:g/threads/:t/messages        history, or a long-poll with ?after=&wait=
 *   POST   /groups/:g/threads/:t/messages        send { text, mentions? }; :t = new makes the thread
 *   POST   /groups/:g/threads/:t/stop            stop { humaId? } (every working huma without it)
 */

import { Humanik } from '../humanikClient.js';
import { endUserId, type EndUserAuth } from './auth/endUser.js';
import { memoryLimiter, type RateLimiter } from './concurrency/memoryLimiter.js';
import type { GroupStore } from './store/groupStore.js';
import type { RouteLimits } from './routes/routeContext.js';
import type { GroupRouteContext, Unmentioned } from './routes/groupRouteContext.js';
import { addHuma, createGroup, deleteGroup, getGroup, listGroups, listHumas, removeHuma, renameGroup, type HumaOption } from './routes/groupRoutes.js';
import {
  archiveGroupThread,
  createGroupThread,
  getGroupThread,
  groupHistory,
  listGroupThreads,
  NEW_GROUP_THREAD_ID,
  pollGroupMessages,
  renameGroupThread,
  sendGroupMessage,
  stopGroupThread,
} from './routes/groupThreadRoutes.js';
import { readJsonBody } from './services/jsonBody.js';
import { fileLimits, readSendBody, type FileLimits } from './services/sendBody.js';
import { failResponse } from './services/jsonResponses.js';
import { errorResponse } from './services/routeError.js';

export interface HumaGroupHandlerOptions<TNative = unknown> {
  /**
   * The humi your users may put in a group: ids, or `{ id, name }` to show a name in the picker.
   * Your key must hold `huma:use` on each. A user never adds a huma that is not here.
   */
  humas: Array<string | { id: string; name?: string }>;
  /** A ready client; or apiKey / workspaceId / baseURL and the handler builds one (env defaults apply). */
  client?: Humanik;
  apiKey?: string;
  workspaceId?: string;
  baseURL?: string;
  /** The signed-in end user's id; null means not signed in → 401. */
  auth: EndUserAuth<TNative>;
  /** Which of your users are in which group. Required: there is no silent default in production. */
  groups: GroupStore;
  /**
   * The user's name on their messages: the humi read it, and so do the group's other users.
   * Default `User`. Gets the web Request and the framework's own request, like `auth`.
   */
  author?: (req: Request, native: TNative | undefined) => string | null | Promise<string | null>;
  /**
   * Who a message with no mentions wakes. `all` (the default) is what HumaChat does for a person:
   * every huma in the group gets it, each told it was for the whole group, and answers only if it
   * is the one to answer. `nobody`: a huma works only when mentioned.
   */
  unmentioned?: Unmentioned;
  /** `createsPerDay`: new groups and empty threads together, per user per UTC day. Default 100. */
  limits?: { maxChars?: number; perMinute?: number; perDay?: number; createsPerDay?: number };
  /**
   * Lets users send files with a message: `true` for HumaChat's limits (20 files, 50 MB each,
   * 100 MB together), or lower ones. Off by default. Each upload is held in this server's memory
   * while it is passed on. Since 0.10.0.
   */
  files?: boolean | Partial<FileLimits>;
  /** Defaults to memoryLimiter(). */
  limiter?: RateLimiter;
  /** Prefixed to each message, stripped on the way back, as in createHumaChatHandler. */
  context?: (req: Request, body: unknown) => string | Promise<string | null> | null;
  /** Seconds a long-poll is held, 1-50. Default 25. */
  maxWait?: number;
  /** For logging; never changes the response. */
  onError?: (err: unknown, req: Request) => void;
}

export interface HumaGroupHandler<TNative = unknown> {
  handle(request: Request, native?: TNative): Promise<Response>;
}

const DEFAULT_LIMITS: RouteLimits = { maxChars: 100_000, perMinute: 30, perDay: 1000, createsPerDay: 100 };

export function createHumaGroupHandler<TNative = unknown>(opts: HumaGroupHandlerOptions<TNative>): HumaGroupHandler<TNative> {
  const limiter = opts.limiter ?? memoryLimiter();
  const limits: RouteLimits = {
    maxChars: opts.limits?.maxChars ?? DEFAULT_LIMITS.maxChars,
    perMinute: opts.limits?.perMinute ?? DEFAULT_LIMITS.perMinute,
    perDay: opts.limits?.perDay ?? DEFAULT_LIMITS.perDay,
    createsPerDay: opts.limits?.createsPerDay ?? DEFAULT_LIMITS.createsPerDay,
  };
  const humas: HumaOption[] = [];
  for (const h of opts.humas ?? []) {
    const id = (typeof h === 'string' ? h : h?.id)?.trim();
    if (!id || humas.some((x) => x.id === id)) continue;
    humas.push({ id, name: (typeof h === 'string' ? '' : h.name?.trim()) || id });
  }
  const allowed = new Set(humas.map((h) => h.id));
  const context = opts.context ?? (async () => null);
  const uploads = fileLimits(opts.files);
  const maxWait = Math.max(1, Math.min(50, Math.round(opts.maxWait ?? 25)));
  const unmentioned: Unmentioned = opts.unmentioned === 'nobody' ? 'nobody' : 'all';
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
        if (humas.length === 0) return failResponse(503, 'not_configured', 'humas is empty: list the humi users may add.');
        if (!cachedClient) {
          try {
            cachedClient = new Humanik({ apiKey: opts.apiKey, workspaceId: opts.workspaceId, baseURL: opts.baseURL });
          } catch (err) {
            report(err);
            return failResponse(503, 'not_configured', 'Set HUMANIK_API_KEY and HUMANIK_WORKSPACE_ID, or pass apiKey and workspaceId.');
          }
        }

        const userId = await endUserId(opts.auth, request, native);
        if (userId === null) return failResponse(401, 'unauthorized', 'Sign in first.');

        const url = new URL(request.url);
        const route = matchGroupRoute(request.method, url.pathname);
        if (!route) return failResponse(404, 'not_found', 'No such route.');

        // Not this user's group: HumaChat is never called for it.
        if (route.groupId !== undefined && !(await opts.groups.isIn(userId, route.groupId))) {
          return failResponse(404, 'not_found', 'Not a group.');
        }

        const ctx: GroupRouteContext = {
          request,
          userId,
          client: cachedClient,
          signal: request.signal,
          groups: opts.groups,
          humas,
          allowedHuma: (id) => allowed.has(id),
          limiter,
          limits,
          unmentioned,
          author: async (req) => ((await opts.author?.(req, native)) ?? '').trim() || 'User',
          context: (req, body) => Promise.resolve(context(req, body)),
          maxWait,
        };

        const g = route.groupId!;
        const t = route.threadId!;
        const body = async () => readJsonBody(request);
        // `await` on purpose: a bare `return promise` would escape the catch below.
        switch (route.action) {
          case 'listHumas':
            return listHumas(ctx);
          case 'listGroups':
            return await listGroups(ctx);
          case 'createGroup': {
            const b = await body();
            return b.error ?? (await createGroup(ctx, b.value));
          }
          case 'getGroup':
            return await getGroup(ctx, g);
          case 'renameGroup': {
            const b = await body();
            return b.error ?? (await renameGroup(ctx, g, b.value));
          }
          case 'deleteGroup':
            return await deleteGroup(ctx, g);
          case 'addHuma': {
            const b = await body();
            return b.error ?? (await addHuma(ctx, g, b.value));
          }
          case 'removeHuma':
            return await removeHuma(ctx, g, route.memberId!);
          case 'listThreads':
            return await listGroupThreads(ctx, g);
          case 'createThread': {
            const b = await body();
            return b.error ?? (await createGroupThread(ctx, g, b.value));
          }
          case 'getThread':
            return t === NEW_GROUP_THREAD_ID ? failResponse(404, 'not_found', 'Not a thread.') : await getGroupThread(ctx, g, t);
          case 'renameThread': {
            const b = await body();
            return b.error ?? (await renameGroupThread(ctx, g, t, b.value));
          }
          case 'archiveThread':
            return await archiveGroupThread(ctx, g, t);
          case 'messages':
            if (url.searchParams.has('after')) return await pollGroupMessages(ctx, g, t, url.searchParams);
            if (url.searchParams.has('wait')) return failResponse(400, 'invalid_request', 'wait needs the after parameter.');
            return await groupHistory(ctx, g, t, url.searchParams.get('cursor'));
          case 'send': {
            const b = await readSendBody(request, uploads);
            return b.error ?? (await sendGroupMessage(ctx, g, t, b.value, b.files));
          }
          case 'stop': {
            const b = await body();
            return b.error ?? (await stopGroupThread(ctx, g, t, b.value));
          }
        }
      } catch (err) {
        return errorResponse(err, report);
      }
    },
  };
}

type GroupAction =
  | 'listHumas'
  | 'listGroups'
  | 'createGroup'
  | 'getGroup'
  | 'renameGroup'
  | 'deleteGroup'
  | 'addHuma'
  | 'removeHuma'
  | 'listThreads'
  | 'createThread'
  | 'getThread'
  | 'renameThread'
  | 'archiveThread'
  | 'messages'
  | 'send'
  | 'stop';

interface GroupRoute {
  action: GroupAction;
  groupId?: string;
  threadId?: string;
  memberId?: string;
}

/**
 * The route under the mount. The path is read from its last `groups` or `humas` segment, so a
 * bare Web handler works when the URL still carries the mount path.
 */
export function matchGroupRoute(method: string, pathname: string): GroupRoute | null {
  const segs = pathname.split('/').filter((s) => s !== '').map((s) => decodeURIComponent(s));
  for (let i = segs.length - 1; i >= 0; i--) {
    if (segs[i] !== 'groups' && segs[i] !== 'humas') continue;
    const r = matchFrom(method, segs.slice(i));
    if (r) return r;
  }
  return null;
}

function matchFrom(method: string, s: string[]): GroupRoute | null {
  if (s[0] === 'humas') return s.length === 1 && method === 'GET' ? { action: 'listHumas' } : null;
  const [, g, part, id, leaf] = s;
  if (s.length === 1) {
    if (method === 'GET') return { action: 'listGroups' };
    if (method === 'POST') return { action: 'createGroup' };
    return null;
  }
  if (s.length === 2) {
    if (method === 'GET') return { action: 'getGroup', groupId: g };
    if (method === 'PATCH') return { action: 'renameGroup', groupId: g };
    if (method === 'DELETE') return { action: 'deleteGroup', groupId: g };
    return null;
  }
  if (part === 'members') {
    if (s.length === 3 && method === 'POST') return { action: 'addHuma', groupId: g };
    if (s.length === 4 && method === 'DELETE') return { action: 'removeHuma', groupId: g, memberId: id };
    return null;
  }
  if (part !== 'threads') return null;
  if (s.length === 3) {
    if (method === 'GET') return { action: 'listThreads', groupId: g };
    if (method === 'POST') return { action: 'createThread', groupId: g };
    return null;
  }
  if (s.length === 4) {
    if (method === 'GET') return { action: 'getThread', groupId: g, threadId: id };
    if (method === 'PATCH') return { action: 'renameThread', groupId: g, threadId: id };
    if (method === 'DELETE') return { action: 'archiveThread', groupId: g, threadId: id };
    return null;
  }
  if (s.length === 5 && leaf === 'messages') {
    if (method === 'GET') return { action: 'messages', groupId: g, threadId: id };
    if (method === 'POST') return { action: 'send', groupId: g, threadId: id };
  }
  if (s.length === 5 && leaf === 'stop' && method === 'POST') return { action: 'stop', groupId: g, threadId: id };
  return null;
}

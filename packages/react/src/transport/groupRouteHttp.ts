/**
 * UP: browser → the developer's group handler (`createHumaGroupHandler` in @humanikio/sdk/server),
 * over HTTP at `api`. One function per route; the same envelope and errors as humaRouteHttp.
 */

import type { HumaDraft, HumaRouteOptions, PageContext, ThreadStatus } from '../types.js';
import type { GroupMemberView, GroupMessageView, GroupThreadView, GroupView, HumaOption } from '../groupTypes.js';
import { routeCaller, sendBody } from './humaRouteHttp.js';

export interface GroupRoutes {
  listHumas(signal?: AbortSignal): Promise<HumaOption[]>;
  listGroups(signal?: AbortSignal): Promise<GroupView[]>;
  createGroup(name: string, humaIds: string[] | undefined, signal?: AbortSignal): Promise<GroupView>;
  getGroup(g: string, signal?: AbortSignal): Promise<{ id: string; name: string; members: GroupMemberView[] }>;
  renameGroup(g: string, name: string, signal?: AbortSignal): Promise<{ id: string; name: string }>;
  deleteGroup(g: string, signal?: AbortSignal): Promise<unknown>;
  addHuma(g: string, humaId: string, signal?: AbortSignal): Promise<GroupMemberView>;
  removeHuma(g: string, humaId: string, signal?: AbortSignal): Promise<unknown>;
  listThreads(g: string, signal?: AbortSignal): Promise<GroupThreadView[]>;
  threadStatus(
    g: string,
    t: string,
    signal?: AbortSignal,
  ): Promise<{ status: ThreadStatus; archived: boolean; progress: HumaDraft | null; workingBy: string[] }>;
  renameThread(g: string, t: string, title: string, signal?: AbortSignal): Promise<GroupThreadView>;
  archiveThread(g: string, t: string, signal?: AbortSignal): Promise<unknown>;
  history(g: string, t: string, signal?: AbortSignal, cursor?: string): Promise<{ messages: GroupMessageView[]; nextCursor?: string | null }>;
  poll(g: string, t: string, after: string, wait: number, signal?: AbortSignal): Promise<{ messages: GroupMessageView[]; timedOut: boolean }>;
  send(
    g: string,
    t: string,
    text: string,
    mentions: string[],
    page: PageContext | undefined,
    files?: File[],
  ): Promise<{ threadId: string; messageId: string; message?: GroupMessageView; messages?: GroupMessageView[] }>;
  stop(g: string, t: string, humaId: string | undefined, signal?: AbortSignal): Promise<{ stopped: string[] }>;
}

export function groupRouteHttp(options: () => HumaRouteOptions): GroupRoutes {
  const call = routeCaller(options);
  const e = encodeURIComponent;
  const gp = (g: string) => `/groups/${e(g)}`;
  const tp = (g: string, t: string) => `${gp(g)}/threads/${e(t)}`;
  return {
    listHumas: (s) => call('GET', '/humas', undefined, s),
    listGroups: (s) => call('GET', '/groups', undefined, s),
    createGroup: (name, humaIds, s) => call('POST', '/groups', humaIds ? { name, humaIds } : { name }, s),
    getGroup: (g, s) => call('GET', gp(g), undefined, s),
    renameGroup: (g, name, s) => call('PATCH', gp(g), { name }, s),
    deleteGroup: (g, s) => call('DELETE', gp(g), undefined, s),
    addHuma: (g, humaId, s) => call('POST', `${gp(g)}/members`, { humaId }, s),
    removeHuma: (g, humaId, s) => call('DELETE', `${gp(g)}/members/${e(humaId)}`, undefined, s),
    listThreads: (g, s) => call('GET', `${gp(g)}/threads`, undefined, s),
    threadStatus: (g, t, s) => call('GET', tp(g, t), undefined, s),
    renameThread: (g, t, title, s) => call('PATCH', tp(g, t), { title }, s),
    archiveThread: (g, t, s) => call('DELETE', tp(g, t), undefined, s),
    history: (g, t, s, cursor) => call('GET', `${tp(g, t)}/messages${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, s),
    poll: (g, t, after, wait, s) => call('GET', `${tp(g, t)}/messages?after=${e(after)}&wait=${wait}`, undefined, s),
    // No signal: a send that may have reached the server is never cancelled or retried.
    send: (g, t, text, mentions, page, files) =>
      call('POST', `${tp(g, t)}/messages`, sendBody({ text, mentions, ...(page ? { page } : {}) }, files)),
    stop: (g, t, humaId, s) => call('POST', `${tp(g, t)}/stop`, humaId ? { humaId } : {}, s),
  };
}

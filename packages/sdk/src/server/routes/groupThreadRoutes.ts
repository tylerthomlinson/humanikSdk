/**
 * A group's threads and messages (createHumaGroupHandler, since 0.7.0). Every user in a group sees
 * the same threads: the list is HumaChat's, not a per-user store. A send names the humi it wakes
 * (`mentions`); a huma not mentioned does not work. There is no busy check: HumaChat queues a
 * message for a huma that is already working, one queue per huma.
 */

import { createCap } from '../concurrency/createCap.js';
import type { Mention, Thread, ThreadStatus } from '../../types.js';
import type { GroupRouteContext } from './groupRouteContext.js';
import { applyAuthor } from '../services/authorLine.js';
import { applyContext } from '../services/contextLine.js';
import { toGroupMessageView, toGroupMessageViews } from '../services/groupMessageView.js';
import { plainObject } from '../services/jsonBody.js';
import { failResponse, okResponse } from '../services/jsonResponses.js';

export interface GroupThreadView {
  id: string;
  title: string;
  createdAt: string | null;
  lastMessageAt: string | null;
  status: ThreadStatus;
  /** The humi working in it now. */
  workingBy: string[];
}

export const NEW_GROUP_THREAD_ID = 'new';
const DEFAULT_TITLE = 'New thread';

function threadView(t: Thread): GroupThreadView {
  return { id: t.id, title: t.name || DEFAULT_TITLE, createdAt: t.createdAt, lastMessageAt: t.lastMessageAt ?? t.createdAt, status: t.status, workingBy: t.workingBy };
}

/** The group's threads, newest activity first, each with its live status. */
export async function listGroupThreads(ctx: GroupRouteContext, groupId: string): Promise<Response> {
  const threads = await ctx.client.humachat.group(groupId).threads.list({}, { signal: ctx.signal });
  const views = threads.map(threadView);
  views.sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  return okResponse(views);
}

export async function createGroupThread(ctx: GroupRouteContext, groupId: string, body: unknown): Promise<Response> {
  if (body !== null && !plainObject(body)) return failResponse(400, 'invalid_request', 'The body must be a JSON object.');
  const raw = body !== null && typeof body.title === 'string' ? body.title.trim() : '';
  const title = raw === '' ? DEFAULT_TITLE : raw;
  if (title.length > ctx.limits.maxChars) return failResponse(400, 'invalid_request', `The title is limited to ${ctx.limits.maxChars} characters.`);
  const refused = await createCap(ctx);
  if (refused) return refused;
  const thread = await ctx.client.humachat.group(groupId).threads.create({ name: title }, { signal: ctx.signal });
  return okResponse(threadView(thread), 201);
}

/** Live status, with who is working, what they answer, what waits, and the text so far. */
export async function getGroupThread(ctx: GroupRouteContext, groupId: string, threadId: string): Promise<Response> {
  const t = await ctx.client.humachat.group(groupId).threads.get(threadId, { signal: ctx.signal });
  return okResponse({ status: t.status, archived: t.archived, progress: t.progress, workingOn: t.workingOn, queued: t.queued, workingBy: t.workingBy });
}

export async function renameGroupThread(ctx: GroupRouteContext, groupId: string, threadId: string, body: unknown): Promise<Response> {
  if (!plainObject(body) || typeof body.title !== 'string' || body.title.trim() === '') {
    return failResponse(400, 'invalid_request', 'A non-empty title is required.');
  }
  const title = (body.title as string).trim();
  if (title.length > ctx.limits.maxChars) return failResponse(400, 'invalid_request', `The title is limited to ${ctx.limits.maxChars} characters.`);
  const t = await ctx.client.humachat.group(groupId).threads.rename(threadId, title, { signal: ctx.signal });
  return okResponse(threadView(t));
}

/** Archives the thread for everyone in the group. */
export async function archiveGroupThread(ctx: GroupRouteContext, groupId: string, threadId: string): Promise<Response> {
  await ctx.client.humachat.group(groupId).threads.archive(threadId, { signal: ctx.signal });
  return okResponse({ id: threadId, archived: true });
}

export async function groupHistory(ctx: GroupRouteContext, groupId: string, threadId: string, cursor: string | null): Promise<Response> {
  const page = await ctx.client.humachat.group(groupId).messages.list({ threadId, cursor: cursor || undefined }, { signal: ctx.signal });
  return okResponse({ messages: toGroupMessageViews(page.messages, ctx.userId), nextCursor: page.nextCursor });
}

export async function pollGroupMessages(ctx: GroupRouteContext, groupId: string, threadId: string, query: URLSearchParams): Promise<Response> {
  const after = query.get('after');
  if (!after) return failResponse(400, 'invalid_request', 'The after parameter is required.');
  const wait = query.get('wait') === null ? ctx.maxWait : Math.round(Number(query.get('wait')));
  if (!Number.isFinite(wait)) return failResponse(400, 'invalid_request', 'wait must be a number of seconds.');
  const held = Math.max(1, Math.min(ctx.maxWait, Math.min(50, wait)));
  const result = await ctx.client.humachat.group(groupId).messages.poll({ threadId, after, wait: held }, { signal: ctx.signal });
  return okResponse({ messages: toGroupMessageViews(result.messages, ctx.userId), timedOut: result.timedOut });
}

/**
 * A send. `threadId` of `new` makes the thread first. `mentions`: huma ids from the handler's
 * `humas`, or `'all'`; anything else is refused before HumaChat is called.
 */
export async function sendGroupMessage(ctx: GroupRouteContext, groupId: string, threadId: string, body: unknown, files: File[] = []): Promise<Response> {
  if (!plainObject(body)) return failResponse(400, 'invalid_request', 'The body must be a JSON object with a text.');
  const text = typeof body.text === 'string' ? body.text : '';
  if (text.trim() === '' && files.length === 0) return failResponse(400, 'invalid_request', 'text is required and may not be blank.');
  if (text.length > ctx.limits.maxChars) return failResponse(400, 'message_too_long', `Messages are limited to ${ctx.limits.maxChars} characters.`);

  const rawMentions = body.mentions === undefined ? [] : body.mentions;
  if (!Array.isArray(rawMentions) || rawMentions.some((m) => typeof m !== 'string')) {
    return failResponse(400, 'invalid_request', "mentions must be a list of huma ids, or ['all'].");
  }
  const named = rawMentions as string[];
  if (named.some((id) => id !== 'all' && !ctx.allowedHuma(id))) {
    return failResponse(400, 'huma_not_allowed', 'A mention names a huma this app does not offer.');
  }

  const perMinute = await ctx.limiter.hit(`${ctx.userId}:per-minute`, ctx.limits.perMinute, 60);
  if (perMinute !== null) return failResponse(429, 'rate_limited', 'Too many messages this minute.', { retryAfter: perMinute });
  const day = new Date().toISOString().slice(0, 10);
  const perDay = await ctx.limiter.hit(`${ctx.userId}:per-day:${day}`, ctx.limits.perDay, 86_400);
  if (perDay !== null) return failResponse(429, 'daily_cap', 'The daily message limit is reached.', { retryAfter: perDay });

  const group = ctx.client.humachat.group(groupId);
  let target = threadId;
  if (threadId === NEW_GROUP_THREAD_ID) {
    const created = await group.threads.create({ name: threadNameFrom(text.trim() === '' ? (files[0]?.name ?? '') : text) }, { signal: ctx.signal });
    target = created.id;
  }

  const mentions: Mention[] = named.length > 0 ? named.map((id) => mentionOf(ctx, id)) : ctx.unmentioned === 'all' ? ['all'] : [];
  const prefix = await ctx.context(ctx.request, body);
  const content = applyAuthor(applyContext(text, prefix), ctx.userId, await ctx.author(ctx.request));
  const sent = await group.messages.send({ threadId: target, content, mentions, files }, { signal: ctx.signal });
  await ctx.groups.touch(groupId, new Date().toISOString());
  return okResponse({ threadId: target, messageId: sent.id, message: toGroupMessageView(sent, ctx.userId), ...(files.length > 0 ? { messages: toGroupMessageViews(sent.messages, ctx.userId) } : {}) }, 202);
}

/** Stops one huma (`humaId`), or every huma working in the thread. */
export async function stopGroupThread(ctx: GroupRouteContext, groupId: string, threadId: string, body: unknown): Promise<Response> {
  const humaId = plainObject(body) && typeof body.humaId === 'string' ? body.humaId : null;
  const group = ctx.client.humachat.group(groupId);
  if (humaId) {
    const r = await group.threads.stop(threadId, { signal: ctx.signal, humaId });
    return okResponse({ stopped: r.stopped ? [humaId] : [] });
  }
  const thread = await group.threads.get(threadId, { signal: ctx.signal });
  const results = await Promise.all(thread.workingBy.map(async (id) => ({ id, r: await group.threads.stop(threadId, { signal: ctx.signal, humaId: id }) })));
  return okResponse({ stopped: results.filter((x) => x.r.stopped).map((x) => x.id) });
}

function mentionOf(ctx: GroupRouteContext, id: string): Mention {
  if (id === 'all') return 'all';
  const name = ctx.humas.find((h) => h.id === id)?.name;
  return name ? { id, name } : id;
}

function threadNameFrom(text: string): string {
  const firstLine = text.trim().split('\n')[0]?.trim() ?? '';
  return firstLine === '' ? DEFAULT_TITLE : firstLine.slice(0, 60);
}

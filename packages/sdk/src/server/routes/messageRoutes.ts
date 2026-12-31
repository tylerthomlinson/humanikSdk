/**
 * The message routes (spec section 5.2): history, the long-poll, send and stop. History and
 * the poll come back oldest first as MessageViews; a send is the only route that can start the
 * huma's work, so it carries the limits, the context line and the busy check.
 */

import type { RouteContext } from './routeContext.js';
import { NEW_THREAD_ID } from './threadRoutes.js';
import { sendBlocker } from '../concurrency/busyCheck.js';
import { applyContext } from '../services/contextLine.js';
import { albumsInOrder, toMessageView } from '../services/messageView.js';
import { failResponse, okResponse } from '../services/jsonResponses.js';
import { afterGone } from '../services/routeError.js';

/** One page of history, oldest first: the newest, or the one before `cursor` (a page's `nextCursor`). */
export async function messageHistory(ctx: RouteContext, threadId: string, cursor: string | null): Promise<Response> {
  const page = await (await ctx.dm()).messages.list({ threadId, cursor: cursor || undefined }, { signal: ctx.signal });
  return okResponse({ messages: albumsInOrder(page.messages).map(toMessageView), nextCursor: page.nextCursor });
}

/** One long-poll: the lines after `after`, held open up to `maxWait` seconds. */
export async function pollMessages(ctx: RouteContext, threadId: string, query: URLSearchParams): Promise<Response> {
  const after = query.get('after');
  if (!after) return failResponse(400, 'invalid_request', 'The after parameter is required.');

  const wait = query.get('wait') === null ? ctx.maxWait : Math.round(Number(query.get('wait')));
  if (!Number.isFinite(wait)) return failResponse(400, 'invalid_request', 'wait must be a number of seconds.');
  const held = Math.max(1, Math.min(ctx.maxWait, Math.min(50, wait)));

  const dm = await ctx.dm();
  let result: Awaited<ReturnType<typeof dm.messages.poll>>;
  try {
    result = await dm.messages.poll({ threadId, after, wait: held }, { signal: ctx.signal });
  } catch (err) {
    const gone = afterGone(err);
    if (gone) return gone;
    throw err;
  }
  const newest = result.messages[result.messages.length - 1];
  if (newest) await ctx.ownership.touch(ctx.userId, threadId, newest.createdAt || new Date().toISOString());
  return okResponse({ messages: albumsInOrder(result.messages).map(toMessageView), timedOut: result.timedOut });
}

/**
 * A send. `threadId` of `new` makes the thread first, named from the first line of the text (or
 * the first file's name). With files the text may be blank, and `messages` in the answer holds the
 * stored lines, one for each file.
 * A send that reaches HumaChat is never retried here: on failure the message may already be
 * stored, and the browser keeps the copy it already showed.
 */
export async function sendMessage(ctx: RouteContext, threadId: string, body: unknown, files: File[] = []): Promise<Response> {
  // Validate and rate-limit before the direct message is opened, so a refused send makes no
  // HumaChat call at all.
  if (!plainBody(body)) return failResponse(400, 'invalid_request', 'The body must be a JSON object with a text.');
  const text = typeof body.text === 'string' ? (body.text as string) : '';
  if (text.trim() === '' && files.length === 0) return failResponse(400, 'invalid_request', 'text is required and may not be blank.');
  if (text.length > ctx.limits.maxChars) {
    return failResponse(400, 'message_too_long', `Messages are limited to ${ctx.limits.maxChars} characters.`);
  }

  const perMinute = await ctx.limiter.hit(`${ctx.userId}:per-minute`, ctx.limits.perMinute, 60);
  if (perMinute !== null) {
    return failResponse(429, 'rate_limited', 'Too many messages this minute.', { retryAfter: perMinute });
  }
  const day = new Date().toISOString().slice(0, 10);
  const perDay = await ctx.limiter.hit(`${ctx.userId}:per-day:${day}`, ctx.limits.perDay, 86_400);
  if (perDay !== null) {
    return failResponse(429, 'daily_cap', 'The daily message limit is reached.', { retryAfter: perDay });
  }

  const dm = await ctx.dm();
  let target = threadId;
  if (threadId === NEW_THREAD_ID) {
    const name = threadNameFrom(text.trim() === '' ? (files[0]?.name ?? '') : text);
    const created = await dm.threads.create({ name }, { signal: ctx.signal });
    await ctx.ownership.add(ctx.userId, { id: created.id, title: created.name, createdAt: created.createdAt ?? new Date().toISOString() });
    target = created.id;
  } else {
    const blocker = await sendBlocker(dm, threadId, ctx.whenBusy, ctx.signal);
    if (blocker === 'archived') return failResponse(409, 'thread_archived', 'This thread is archived.');
    if (blocker === 'busy') return failResponse(409, 'run_in_progress', 'The huma is still working in this thread.');
  }

  const prefix = await ctx.context(ctx.request, body);
  const sent = await dm.messages.send({ threadId: target, content: applyContext(text, prefix), files }, { signal: ctx.signal });
  if (threadId !== NEW_THREAD_ID) await ctx.ownership.touch(ctx.userId, target, new Date().toISOString());
  return okResponse({ threadId: target, messageId: sent.id, ...(files.length > 0 ? { messages: sent.messages.map(toMessageView) } : {}) }, 202);
}

/** Stop the huma's current answer. The client retries the "not started yet" 409. */
export async function stopAnswer(ctx: RouteContext, threadId: string): Promise<Response> {
  const result = await (await ctx.dm()).threads.stop(threadId, { signal: ctx.signal });
  return okResponse({ stopped: result.stopped });
}

/** The first line of the text, capped: a thread name, not a transcript. */
function threadNameFrom(text: string): string {
  const firstLine = text.trim().split('\n')[0]?.trim() ?? '';
  return firstLine === '' ? 'New thread' : firstLine.slice(0, 60);
}

function plainBody(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

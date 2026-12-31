/**
 * The thread routes (spec section 5.2): the user's threads as the app sees them. Which threads and
 * their titles come from the OwnershipStore; live status (the list's too, since 0.6.0), rename and
 * archive go to HumaChat.
 */

import type { ThreadStatus } from '../../types.js';
import type { RouteContext } from './routeContext.js';
import type { OwnershipEntry } from '../store/ownershipStore.js';
import { createCap } from '../concurrency/createCap.js';
import { plainObject } from '../services/jsonBody.js';
import { failResponse, okResponse } from '../services/jsonResponses.js';

export interface ThreadView {
  id: string;
  title: string;
  createdAt: string;
  lastMessageAt: string | null;
  /** The list reports `idle`; the platform fills activity only on a single-thread read. */
  status: ThreadStatus;
}

export const NEW_THREAD_ID = 'new';
const DEFAULT_TITLE = 'New thread';

export function threadViewOf(entry: OwnershipEntry, status: ThreadStatus = 'idle'): ThreadView {
  return {
    id: entry.id,
    title: entry.title,
    createdAt: entry.createdAt,
    lastMessageAt: entry.lastSentAt ?? entry.createdAt,
    status,
  };
}

/**
 * The user's threads, newest activity first, each with its live status. The list is the ownership
 * store's; the status comes from ONE HumaChat thread list (it carries every thread's activity and
 * queue), so a huma working in a thread shows even when this user did not start that work. If
 * that call fails the list still answers, with every thread `idle`.
 */
export async function listThreads(ctx: RouteContext): Promise<Response> {
  const entries = await ctx.ownership.list(ctx.userId);
  entries.sort((a, b) => (b.lastSentAt ?? b.createdAt).localeCompare(a.lastSentAt ?? a.createdAt));
  const live = entries.length > 0 ? await liveStatuses(ctx) : new Map<string, ThreadStatus>();
  return okResponse(entries.map((e) => threadViewOf(e, live.get(e.id) ?? 'idle')));
}

async function liveStatuses(ctx: RouteContext): Promise<Map<string, ThreadStatus>> {
  try {
    const threads = await (await ctx.dm()).threads.list({}, { signal: ctx.signal });
    return new Map(threads.map((t) => [t.id, t.status]));
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    return new Map();
  }
}

/** A new thread, owned by the user. `title` is optional; the API's name defaults to "New thread". */
export async function createThread(ctx: RouteContext, body: unknown): Promise<Response> {
  if (body !== null && !plainObject(body)) {
    return failResponse(400, 'invalid_request', 'The body must be a JSON object.');
  }
  const rawTitle = body !== null && typeof (body as Record<string, unknown>).title === 'string'
    ? ((body as Record<string, unknown>).title as string).trim()
    : '';
  const title = rawTitle === '' ? DEFAULT_TITLE : rawTitle;
  if (title.length > ctx.limits.maxChars) {
    return failResponse(400, 'invalid_request', `The title is limited to ${ctx.limits.maxChars} characters.`);
  }

  const refused = await createCap(ctx);
  if (refused) return refused;
  const thread = await (await ctx.dm()).threads.create({ name: title }, { signal: ctx.signal });
  const createdAt = thread.createdAt ?? new Date().toISOString();
  await ctx.ownership.add(ctx.userId, { id: thread.id, title, createdAt });
  return okResponse({ id: thread.id, title, createdAt, lastMessageAt: null, status: 'idle' }, 201);
}

/**
 * Live status from HumaChat, with the huma's text so far while it works (`progress`, or null), and
 * which messages it is answering (`workingOn`) or has waiting (`queued`), so the browser can tell
 * work on this user's message from work it did not ask for (since 0.6.0).
 */
export async function getThread(ctx: RouteContext, threadId: string): Promise<Response> {
  const thread = await (await ctx.dm()).threads.get(threadId, { signal: ctx.signal });
  return okResponse({
    status: thread.status,
    archived: thread.archived,
    progress: thread.progress,
    workingOn: thread.workingOn,
    queued: thread.queued,
  });
}

/** Rename in HumaChat and in the user's list. */
export async function renameThread(ctx: RouteContext, threadId: string, body: unknown): Promise<Response> {
  if (!plainObject(body) || typeof body.title !== 'string' || body.title.trim() === '') {
    return failResponse(400, 'invalid_request', 'A non-empty title is required.');
  }
  const title = (body.title as string).trim();
  if (title.length > ctx.limits.maxChars) {
    return failResponse(400, 'invalid_request', `The title is limited to ${ctx.limits.maxChars} characters.`);
  }

  await (await ctx.dm()).threads.rename(threadId, title, { signal: ctx.signal });
  await ctx.ownership.rename(ctx.userId, threadId, title);
  const entry = (await ctx.ownership.list(ctx.userId)).find((e) => e.id === threadId);
  return okResponse(
    entry
      ? threadViewOf(entry)
      : { id: threadId, title, createdAt: '', lastMessageAt: null, status: 'idle' as const },
  );
}

/** Archive in HumaChat, then drop the thread from the user's list. */
export async function removeThread(ctx: RouteContext, threadId: string): Promise<Response> {
  await (await ctx.dm()).threads.archive(threadId, { signal: ctx.signal });
  await ctx.ownership.remove(ctx.userId, threadId);
  return okResponse({ id: threadId, archived: true });
}

/**
 * `dm.threads`: one thread per separate conversation (apps.mdx steps 3, 6 and 8). Archive keeps
 * the history; delete removes it for everyone and needs `groupchat:manage`.
 */

import { NotFoundError } from '../errors/apiErrors.js';
import type { RequestOptions, StopResult, Thread } from '../types.js';
import { stopThread, type StopOptions } from './actions/stopThread.js';
import { chatPath, threadPath, type ApiThread, type DirectMessageContext } from './humachatApiShapes.js';
import { normaliseThread, queueKeyOf } from './services/normaliseThread.js';

export class ThreadsResource {
  constructor(private readonly ctx: DirectMessageContext) {}

  async create(params: { name?: string } = {}, opts: RequestOptions = {}): Promise<Thread> {
    const res = await this.ctx.http.request<{ thread: ApiThread }>({
      method: 'POST',
      path: chatPath(this.ctx, '/threads'),
      query: { workspaceId: this.ctx.workspaceId },
      body: params.name === undefined ? {} : { name: params.name },
      // Making a thread is not safe to repeat (a second call makes a second thread).
      retry: 'rateLimitOnly',
      ...opts,
    });
    return normaliseThread(res.thread);
  }

  async list(params: { includeArchived?: boolean } = {}, opts: RequestOptions = {}): Promise<Thread[]> {
    const res = await this.ctx.http.request<{ threads: ApiThread[] }>({
      method: 'GET',
      path: chatPath(this.ctx, '/threads'),
      query: { workspaceId: this.ctx.workspaceId, includeArchived: params.includeArchived ? 'true' : undefined },
      retry: 'safe',
      ...opts,
    });
    return (res.threads ?? []).map(normaliseThread);
  }

  async get(threadId: string, opts: RequestOptions = {}): Promise<Thread> {
    return normaliseThread(await this.getRaw(threadId, opts));
  }

  rename(threadId: string, name: string, opts: RequestOptions = {}): Promise<Thread> {
    return this.update(threadId, { name }, opts);
  }

  archive(threadId: string, opts: RequestOptions = {}): Promise<Thread> {
    return this.update(threadId, { archived: true }, opts);
  }

  restore(threadId: string, opts: RequestOptions = {}): Promise<Thread> {
    return this.update(threadId, { archived: false }, opts);
  }

  /** Deletes every message in the thread, for everyone. Cannot be undone. Needs `groupchat:manage`. */
  async delete(threadId: string, opts: RequestOptions = {}): Promise<void> {
    await this.ctx.http.request({
      method: 'DELETE',
      path: threadPath(this.ctx, threadId),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'rateLimitOnly',
      ...opts,
    });
  }

  stop(threadId: string, opts: StopOptions = {}): Promise<StopResult> {
    return stopThread(this.ctx, threadId, opts);
  }

  /** Takes a waiting message off the queue. It stays in the thread; the huma is not handed it. */
  async unqueue(threadId: string, messageId: string, opts: RequestOptions = {}): Promise<void> {
    const key = queueKeyOf(await this.getRaw(threadId, opts), messageId);
    if (key === null) {
      throw new NotFoundError({
        status: 404,
        message: `Message ${messageId} is not waiting in thread ${threadId}.`,
        requestId: opts.requestId ?? '',
      });
    }
    await this.ctx.http.request({
      method: 'DELETE',
      path: threadPath(this.ctx, threadId, `/queue/${encodeURIComponent(key)}/${encodeURIComponent(messageId)}`),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'safe',
      ...opts,
    });
  }

  private async update(threadId: string, patch: { name?: string; archived?: boolean }, opts: RequestOptions): Promise<Thread> {
    const res = await this.ctx.http.request<{ thread: ApiThread }>({
      method: 'PATCH',
      path: threadPath(this.ctx, threadId),
      body: { workspaceId: this.ctx.workspaceId, ...patch },
      retry: 'safe',
      ...opts,
    });
    return normaliseThread(res.thread);
  }

  private async getRaw(threadId: string, opts: RequestOptions): Promise<ApiThread> {
    const res = await this.ctx.http.request<{ thread: ApiThread }>({
      method: 'GET',
      path: threadPath(this.ctx, threadId),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'safe',
      ...opts,
    });
    return res.thread;
  }
}

/**
 * A group chat your app made (`humanik.humachat.createGroup`, since 0.7.0): your program and one or
 * more humi. The same threads and messages as a direct message, plus its members, and a send names
 * the humi it wakes (`mentions`). A huma that is not mentioned reads the message but does not work.
 */

import type { RequestOptions, StopResult } from '../types.js';
import { chatPath, type DirectMessageContext } from './humachatApiShapes.js';
import { GroupMembersResource } from './groupMembersResource.js';
import { MessagesResource } from './messagesResource.js';
import { ThreadsResource } from './threadsResource.js';

export interface GroupInfo {
  id: string;
  name: string;
  description: string;
  createdAt: string | null;
  raw: unknown;
}

export class GroupChat {
  readonly id: string;
  readonly threads: ThreadsResource;
  readonly messages: MessagesResource;
  readonly members: GroupMembersResource;

  constructor(private readonly ctx: DirectMessageContext, defaultTimeoutMs: number) {
    this.id = ctx.chatId;
    this.threads = new ThreadsResource(ctx);
    this.messages = new MessagesResource(ctx, defaultTimeoutMs);
    this.members = new GroupMembersResource(ctx);
  }

  /** The group's name and description. */
  async get(opts: RequestOptions = {}): Promise<GroupInfo> {
    const res = await this.ctx.http.request<{ groupChat: ApiGroup }>({
      method: 'GET',
      path: chatPath(this.ctx),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'safe',
      ...opts,
    });
    return groupInfoOf(res.groupChat);
  }

  /** Renames the group. Your key must have made it (or hold `groupchat:manage`). */
  async rename(name: string, opts: RequestOptions = {}): Promise<GroupInfo> {
    const res = await this.ctx.http.request<{ groupChat: ApiGroup }>({
      method: 'PATCH',
      path: chatPath(this.ctx),
      body: { workspaceId: this.ctx.workspaceId, name },
      retry: 'safe',
      ...opts,
    });
    return groupInfoOf(res.groupChat);
  }

  /** Deletes the group for everyone: messages, threads, files and members. Cannot be undone. */
  async delete(opts: RequestOptions = {}): Promise<void> {
    await this.ctx.http.request({
      method: 'DELETE',
      path: chatPath(this.ctx),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'rateLimitOnly',
      ...opts,
    });
  }

  /**
   * Stops every huma working in a thread, one call each (the API stops one huma per call when
   * several work). Resolves with one result per huma that was working.
   */
  async stopAll(threadId: string, opts: RequestOptions = {}): Promise<StopResult[]> {
    const thread = await this.threads.get(threadId, opts);
    return Promise.all(thread.workingBy.map((humaId) => this.threads.stop(threadId, { ...opts, humaId })));
  }
}

interface ApiGroup {
  id: string;
  name?: string;
  description?: string;
  createdAt?: string;
}

function groupInfoOf(raw: ApiGroup): GroupInfo {
  return { id: raw.id, name: raw.name ?? '', description: raw.description ?? '', createdAt: raw.createdAt ?? null, raw };
}

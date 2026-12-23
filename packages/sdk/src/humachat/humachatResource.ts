/**
 * `humanik.humachat`: HumaChat as an app. Opens the direct message with a huma once and keeps
 * it (the same key and huma always get the same conversation back, so this is safe to repeat).
 * Since 0.7.0 it also makes group chats: the app and several humi in one conversation.
 */

import type { HumanikApiHttp } from '../transport/humanikApiHttp.js';
import type { RequestOptions } from '../types.js';
import { DirectMessage } from './directMessage.js';
import { GroupChat } from './groupChat.js';

export class HumachatResource {
  private readonly open = new Map<string, Promise<DirectMessage>>();

  constructor(
    private readonly http: HumanikApiHttp,
    private readonly workspaceId: string,
    private readonly defaultTimeoutMs: number,
  ) {}

  /** The app's direct message with `humaId`. Opened on first use, then cached. */
  openDirectMessage(humaId: string, opts: RequestOptions = {}): Promise<DirectMessage> {
    let dm = this.open.get(humaId);
    if (!dm) {
      dm = this.request(humaId, opts);
      this.open.set(humaId, dm);
      dm.catch(() => this.open.delete(humaId));
    }
    return dm;
  }

  /**
   * Makes a group chat. Your app joins as its owner; `humaIds` join with it, each one your key
   * holds `huma:use` on (one refused huma refuses the whole group: BadRequestError, nothing made).
   * The key needs `groupchat:create` (or `groupchat:manage`) on the workspace.
   */
  async createGroup(
    params: { name: string; description?: string; humaIds?: string[] },
    opts: RequestOptions = {},
  ): Promise<GroupChat> {
    const res = await this.http.request<{ groupChat: { id: string } }>({
      method: 'POST',
      path: '/group-chats',
      body: {
        workspaceId: this.workspaceId,
        name: params.name,
        ...(params.description !== undefined ? { description: params.description } : {}),
        ...(params.humaIds?.length ? { members: params.humaIds.map((memberId) => ({ memberId, memberType: 'ai' })) } : {}),
      },
      // A second create makes a second group: retry on 429 only.
      retry: 'rateLimitOnly',
      ...opts,
    });
    return this.group(res.groupChat.id);
  }

  /** A group chat your app is in, by id. Makes no call. */
  group(groupChatId: string): GroupChat {
    return new GroupChat({ http: this.http, workspaceId: this.workspaceId, chatId: groupChatId, humaId: '' }, this.defaultTimeoutMs);
  }

  private async request(humaId: string, opts: RequestOptions): Promise<DirectMessage> {
    const res = await this.http.request<{ groupChat: { id: string } }>({
      method: 'POST',
      path: '/group-chats/pm',
      body: { workspaceId: this.workspaceId, recipientId: humaId, recipientType: 'ai' },
      retry: 'safe',
      ...opts,
    });
    return new DirectMessage(
      { http: this.http, workspaceId: this.workspaceId, chatId: res.groupChat.id, humaId },
      this.defaultTimeoutMs,
    );
  }
}

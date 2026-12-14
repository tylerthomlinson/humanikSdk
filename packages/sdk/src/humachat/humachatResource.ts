/**
 * `humanik.humachat`: HumaChat as an app. Opens the direct message with a huma once and keeps
 * it (the same key and huma always get the same conversation back, so this is safe to repeat).
 */

import type { HumanikApiHttp } from '../transport/humanikApiHttp.js';
import type { RequestOptions } from '../types.js';
import { DirectMessage } from './directMessage.js';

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

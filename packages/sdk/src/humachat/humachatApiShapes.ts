/**
 * The HumaChat API's own shapes, as far as this SDK reads them
 * (humanikDocs/openapi/humachat.yaml). Internal: callers see the normalised types in ../types.ts.
 */

import type { HumanikApiHttp } from '../transport/humanikApiHttp.js';

export interface ApiMessage {
  id: string;
  senderId: string;
  senderType: 'human' | 'ai' | 'user' | 'agent' | 'app' | string;
  senderName?: string;
  content?: string;
  threadId?: string;
  replyTo?: { messageId?: string } | null;
  answersMessageIds?: string[];
  systemLine?: { kind?: string; code?: string } | null;
  passedOn?: { from?: string; notDelivered?: boolean } | null;
  /**
   * Sent on a huma's answer but not in the published schema yet: `status: 'stopped'` marks an
   * answer cut short by a stop (todo humachat-apps-doc-gaps.md item 2).
   */
  run?: { status?: string } | null;
  attachment?: { url?: string; fileName?: string; mimeType?: string; sizeBytes?: number } | null;
  attachmentKind?: string;
  album?: { id?: string; index?: number; size?: number } | null;
  createdAt?: string;
}

export interface ApiQueuedMessage {
  messageId: string;
}

export interface ApiThread {
  id: string;
  name?: string;
  archived?: boolean;
  createdAt?: string;
  lastMessageAt?: string | null;
  activity?: Record<string, { messageId?: string; messageIds?: string[]; runId?: string; progress?: { text?: string; updatedAt?: string } }>;
  queue?: Record<string, ApiQueuedMessage[]>;
}

/** A member of a conversation (`GET /group-chats/:id/members`). */
export interface ApiMember {
  id: string;
  memberType: 'human' | 'ai' | 'user' | 'agent' | 'app' | string;
  displayName?: string;
  humaId?: string;
  role?: string;
  addedAt?: string;
}

/** One entry of a send's `mentions`: who it wakes. `type: 'all'` wakes every huma in the group. */
export interface ApiMention {
  memberId: string;
  displayName: string;
  type: 'direct' | 'all';
}

/** What every HumaChat call in one conversation needs: a direct message or a group chat. */
export interface DirectMessageContext {
  http: HumanikApiHttp;
  workspaceId: string;
  chatId: string;
  /** The huma of a direct message; empty in a group chat, where several humi may work. */
  humaId: string;
}

export function chatPath(ctx: DirectMessageContext, rest = ''): string {
  return `/group-chats/${encodeURIComponent(ctx.chatId)}${rest}`;
}

export function threadPath(ctx: DirectMessageContext, threadId: string, rest = ''): string {
  return chatPath(ctx, `/threads/${encodeURIComponent(threadId)}${rest}`);
}

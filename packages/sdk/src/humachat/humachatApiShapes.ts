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
  /**
   * Sent on a huma's answer but not in the published schema yet: `status: 'stopped'` marks an
   * answer cut short by a stop (todo humachat-apps-doc-gaps.md item 2).
   */
  run?: { status?: string } | null;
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

/** What every HumaChat call in one direct message needs. */
export interface DirectMessageContext {
  http: HumanikApiHttp;
  workspaceId: string;
  chatId: string;
  humaId: string;
}

export function chatPath(ctx: DirectMessageContext, rest = ''): string {
  return `/group-chats/${encodeURIComponent(ctx.chatId)}${rest}`;
}

export function threadPath(ctx: DirectMessageContext, threadId: string, rest = ''): string {
  return chatPath(ctx, `/threads/${encodeURIComponent(threadId)}${rest}`);
}

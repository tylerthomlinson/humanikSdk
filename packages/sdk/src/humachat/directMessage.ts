/**
 * The app's direct message with one huma (apps.mdx step 2): the handle every thread and
 * message call hangs off.
 */

import type { Answer } from '../types.js';
import type { DirectMessageContext } from './humachatApiShapes.js';
import { MessagesResource } from './messagesResource.js';
import { ThreadsResource } from './threadsResource.js';

export class DirectMessage {
  /** The conversation id, `pm_…`. */
  readonly id: string;
  readonly humaId: string;
  readonly threads: ThreadsResource;
  readonly messages: MessagesResource;

  constructor(ctx: DirectMessageContext, defaultTimeoutMs: number) {
    this.id = ctx.chatId;
    this.humaId = ctx.humaId;
    this.threads = new ThreadsResource(ctx);
    this.messages = new MessagesResource(ctx, defaultTimeoutMs);
  }

  /** Waits for the huma's answer to a message already sent. Same as `sent.waitForAnswer()`. */
  waitForAnswer(params: { threadId: string; messageId: string; timeout?: number; signal?: AbortSignal }): Promise<Answer> {
    return this.messages.waitForAnswer(params);
  }
}

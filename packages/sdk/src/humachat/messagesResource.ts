/**
 * `dm.messages`: send, read history, and long-poll for new lines (apps.mdx steps 4 and 5).
 * Every list comes back oldest first; the API's newest-first order is reversed here.
 */

import { APIUserAbortError } from '../errors/apiErrors.js';
import type { FileInput, Message, MessagePage, PollResult, RequestOptions, SentMessage, WaitOptions } from '../types.js';
import type { Mention } from '../types.js';
import { chatPath, type ApiMention, type ApiMessage, type DirectMessageContext } from './humachatApiShapes.js';
import { fileForm } from './services/fileForm.js';
import { normaliseMessage } from './services/normaliseMessage.js';
import { waitForAnswer } from './services/waitForAnswer.js';

const PAGE_LIMIT = 100;
const MAX_WAIT_SECONDS = 50;
/** Extra time a long-poll request gets on top of its wait. */
const LONG_POLL_MARGIN_MS = 15_000;
/** The least time a send with files gets: up to 100 MB goes up, and is stored, before the answer. */
const UPLOAD_TIMEOUT_MS = 5 * 60_000;

export class MessagesResource {
  constructor(
    private readonly ctx: DirectMessageContext,
    private readonly defaultTimeoutMs: number,
  ) {}

  /**
   * Sends one message. Retried only on 429: a send that may have reached the API is never
   * repeated, because a second one adds a message and starts the huma again.
   *
   * With `files` (up to 20, 50 MB each, 100 MB together), `content` may be left out. Each file is
   * its own message (`messages` on the result); the huma starts once, for all of them.
   */
  async send(
    params: {
      threadId: string;
      /** The text. May be left out only with `files`. */
      content?: string;
      files?: FileInput[];
      replyToMessageId?: string;
      /**
       * Group chats: who this message wakes (since 0.7.0). A message from an app that mentions no
       * one wakes no huma. Ignored in a direct message, where the huma always wakes.
       */
      mentions?: Mention[];
    },
    opts: RequestOptions = {},
  ): Promise<SentMessage> {
    const mentions = toApiMentions(params.mentions);
    const content = params.content ?? '';
    const files = params.files ?? [];
    const res = await this.ctx.http.request<{ message: ApiMessage; messages?: ApiMessage[] }>(
      files.length > 0
        ? {
            method: 'POST',
            path: chatPath(this.ctx, '/messages/attachment'),
            form: fileForm(
              {
                workspaceId: this.ctx.workspaceId,
                threadId: params.threadId,
                content,
                replyToMessageId: params.replyToMessageId || undefined,
                mentions: mentions.length > 0 ? JSON.stringify(mentions) : undefined,
              },
              files,
            ),
            retry: 'rateLimitOnly',
            ...opts,
            timeout: opts.timeout ?? Math.max(this.defaultTimeoutMs, UPLOAD_TIMEOUT_MS),
          }
        : {
            method: 'POST',
            path: chatPath(this.ctx, '/messages'),
            body: {
              workspaceId: this.ctx.workspaceId,
              threadId: params.threadId,
              content,
              ...(params.replyToMessageId ? { replyToMessageId: params.replyToMessageId } : {}),
              ...(mentions.length > 0 ? { mentions } : {}),
            },
            retry: 'rateLimitOnly',
            ...opts,
          },
    );
    const message = normaliseMessage(res.message);
    const threadId = message.threadId === 'main' ? params.threadId : message.threadId;
    return {
      ...message,
      messages: (res.messages?.length ? res.messages : [res.message]).map(normaliseMessage),
      waitForAnswer: (w: WaitOptions = {}) => this.waitForAnswer({ threadId, messageId: message.id, ...w }),
    };
  }

  /** One page of history. Leave out `cursor` for the newest page. */
  async list(params: { threadId: string; limit?: number; cursor?: string }, opts: RequestOptions = {}): Promise<MessagePage> {
    const res = await this.ctx.http.request<{ messages: ApiMessage[]; nextCursor?: string | null }>({
      method: 'GET',
      path: chatPath(this.ctx, '/messages'),
      query: {
        workspaceId: this.ctx.workspaceId,
        threadId: params.threadId,
        limit: params.limit ?? PAGE_LIMIT,
        cursor: params.cursor,
      },
      retry: 'safe',
      ...opts,
    });
    return { messages: oldestFirst(res.messages), nextCursor: res.nextCursor ?? null };
  }

  /** The whole thread, oldest first. Reads every page before yielding the first message. */
  async *listAll(params: { threadId: string }, opts: RequestOptions = {}): AsyncIterable<Message> {
    const pages: Message[][] = [];
    let cursor: string | undefined;
    do {
      const page = await this.list({ threadId: params.threadId, cursor }, opts);
      pages.push(page.messages);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    for (const page of pages.reverse()) yield* page;
  }

  /** One long-poll: messages newer than `after`, held open up to `wait` seconds (default 50). */
  async poll(params: { threadId: string; after: string; wait?: number }, opts: RequestOptions = {}): Promise<PollResult> {
    const wait = Math.max(0, Math.min(MAX_WAIT_SECONDS, Math.round(params.wait ?? MAX_WAIT_SECONDS)));
    const res = await this.ctx.http.request<{ messages: ApiMessage[]; timedOut?: boolean }>({
      method: 'GET',
      path: chatPath(this.ctx, '/messages'),
      query: {
        workspaceId: this.ctx.workspaceId,
        threadId: params.threadId,
        after: params.after,
        wait,
        limit: PAGE_LIMIT,
      },
      retry: 'safe',
      ...opts,
      timeout: opts.timeout ?? Math.max(this.defaultTimeoutMs, wait * 1000 + LONG_POLL_MARGIN_MS),
    });
    return { messages: oldestFirst(res.messages), timedOut: res.timedOut === true };
  }

  /** Every new message in the thread after `after`, oldest first, until `signal` aborts. */
  async *watch(params: { threadId: string; after: string; wait?: number; signal: AbortSignal }): AsyncIterable<Message> {
    let after = params.after;
    while (!params.signal.aborted) {
      let result: PollResult;
      try {
        result = await this.poll({ threadId: params.threadId, after, wait: params.wait }, { signal: params.signal });
      } catch (err) {
        if (err instanceof APIUserAbortError) return;
        throw err;
      }
      for (const m of result.messages) {
        yield m;
        after = m.id;
      }
    }
  }

  waitForAnswer(params: { threadId: string; messageId: string; timeout?: number; signal?: AbortSignal }) {
    return waitForAnswer(
      ({ after, wait, signal }) => this.poll({ threadId: params.threadId, after, wait }, { signal }),
      params,
    );
  }
}

/** The API's `mentions`: `'all'` once, then each named member once. */
export function toApiMentions(list: Mention[] | undefined): ApiMention[] {
  const out: ApiMention[] = [];
  const seen = new Set<string>();
  for (const m of list ?? []) {
    const id = typeof m === 'string' ? m : m.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (id === 'all') out.push({ memberId: 'all', displayName: 'all', type: 'all' });
    else out.push({ memberId: id, displayName: (typeof m === 'string' ? undefined : m.name) || id, type: 'direct' });
  }
  return out;
}

function oldestFirst(list: ApiMessage[] | undefined): Message[] {
  return (list ?? []).map(normaliseMessage).reverse();
}

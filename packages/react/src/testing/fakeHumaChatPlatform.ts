/**
 * A stateful stand-in for the HumaChat API (the platform behind `@humanikio/sdk`), for the hooks'
 * tests. It speaks the API's own shapes (humanikDocs/openapi/humachat.yaml): newest first on
 * message lists, `ai` senders, `replyTo` / `answersMessageIds`, `systemLine`, `run.status`,
 * `activity` on a working thread, and long-polls that hold until a line arrives or `wait` runs out.
 * Not published (package.json `files` leaves out `src/testing`).
 *
 * Tests drive the huma by hand: `platform.answer(threadId, { replyTo })`.
 */

export const HUMA_ID = '3667be9f-fc84-474c-b6a0-da13d84a7a23';

interface FakeThread {
  id: string;
  name: string;
  archived: boolean;
  createdAt: string;
  /** The user's message the huma is answering now. */
  working: string | null;
  /** What the huma has written so far in this work (`activity.progress`), set by `write`. */
  progress?: { text: string; updatedAt: string } | null;
}

interface FakeMessage {
  id: string;
  senderId: string;
  senderType: 'app' | 'ai' | 'user';
  senderName: string;
  content: string;
  threadId: string;
  createdAt: string;
  replyTo?: { messageId: string } | null;
  answersMessageIds?: string[];
  systemLine?: { kind: string; code: string } | null;
  run?: { status: string } | null;
  passedOn?: { from: string; notDelivered?: true };
}

export interface AnswerInit {
  content?: string;
  replyTo?: string;
  answersMessageIds?: string[];
  systemLine?: { kind: 'run_not_started' | 'run_failed'; code: string };
  stopped?: boolean;
  /** Another huma's answer, passed on by this one. */
  passedOn?: { from: string; notDelivered?: true };
  /** Keep the thread working (another answer follows). */
  keepWorking?: boolean;
}

export class FakeHumaChatPlatform {
  readonly threads = new Map<string, FakeThread>();
  readonly messages = new Map<string, FakeMessage[]>();
  readonly calls: Array<{ method: string; path: string; query: Record<string, string> }> = [];
  /** `not_started`: the cancel route answers 409 as HumaChat does in the first moment of a run. */
  cancelMode: 'ok' | 'not_started' = 'ok';
  /** Real milliseconds a long-poll holds per second of `wait`. Small, so tests stay fast. */
  msPerWaitSecond = 5;
  /** Every long-poll answers 400 with this text. */
  pollFails: string | null = null;
  private seq = 0;
  private clock = Date.parse('2026-12-15T10:00:00.000Z');
  private waiters = new Set<() => void>();

  private now(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  /** Adds a thread the user already has (seed it in the ownership store too). */
  seedThread(id: string, name = 'Earlier chat'): void {
    this.threads.set(id, { id, name, archived: false, createdAt: this.now(), working: null });
    this.messages.set(id, []);
  }

  /** A line from the user, as if sent earlier. Returns its id. */
  seedUserLine(threadId: string, content: string, opts: { working?: boolean } = {}): string {
    const id = `msg_${++this.seq}`;
    this.push(threadId, { id, senderId: 'sa_app', senderType: 'app', senderName: 'App', content, threadId, createdAt: this.now() });
    if (opts.working) this.threads.get(threadId)!.working = id;
    return id;
  }

  /** The huma starts work in a thread that no user line asked for (a schedule, another caller). */
  startWork(threadId: string): void {
    this.threads.get(threadId)!.working = `sched_${++this.seq}`;
  }

  /** The huma writes text it has not posted yet: the thread's `activity.progress` while it works. */
  write(threadId: string, text: string): void {
    this.threads.get(threadId)!.progress = { text, updatedAt: this.now() };
  }

  /** The huma (or the platform) writes a line in the thread. Ends the run unless `keepWorking`. */
  answer(threadId: string, init: AnswerInit = {}): string {
    const id = `run_${String(++this.seq).padStart(8, '0')}-0000-4000-8000-000000000000_${HUMA_ID}`;
    this.push(threadId, {
      id,
      senderId: HUMA_ID,
      senderType: 'ai',
      senderName: 'StepBot',
      content: init.content ?? 'An answer.',
      threadId,
      createdAt: this.now(),
      replyTo: init.replyTo ? { messageId: init.replyTo } : null,
      answersMessageIds: init.answersMessageIds,
      systemLine: init.systemLine ?? null,
      run: init.stopped ? { status: 'stopped' } : null,
      ...(init.passedOn ? { passedOn: init.passedOn } : {}),
    });
    if (!init.keepWorking) {
      this.threads.get(threadId)!.working = null;
      this.threads.get(threadId)!.progress = null;
    }
    return id;
  }

  /** The newest line the app (the user) wrote in a thread. */
  lastUserLine(threadId: string): FakeMessage | undefined {
    return [...(this.messages.get(threadId) ?? [])].reverse().find((m) => m.senderType === 'app');
  }

  private push(threadId: string, m: FakeMessage): void {
    this.messages.get(threadId)!.push(m);
    const wake = [...this.waiters];
    this.waiters.clear();
    for (const w of wake) w();
  }

  private apiThread(t: FakeThread) {
    return {
      id: t.id,
      name: t.name,
      archived: t.archived,
      createdAt: t.createdAt,
      lastMessageAt: null,
      ...(t.working
        ? { activity: { [HUMA_ID]: { messageId: t.working, ...(t.progress ? { progress: t.progress } : {}) } } }
        : {}),
    };
  }

  readonly fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => (query[k] = v));
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    this.calls.push({ method, path, query });
    const signal = init?.signal ?? undefined;
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');

    const okJson = (data: Record<string, unknown>, status = 200) =>
      new Response(JSON.stringify({ success: true, ...data }), { status, headers: { 'content-type': 'application/json' } });
    const failJson = (status: number, error: string) =>
      new Response(JSON.stringify({ success: false, error }), { status, headers: { 'content-type': 'application/json' } });

    if (method === 'POST' && path === '/group-chats/pm') return okJson({ groupChat: { id: 'pm_1' } }, 201);

    if (path === '/group-chats/pm_1/threads' && method === 'GET') {
      const all = [...this.threads.values()].filter((t) => query.includeArchived === 'true' || !t.archived);
      return okJson({ threads: all.map((t) => this.apiThread(t)) });
    }

    if (path === '/group-chats/pm_1/threads' && method === 'POST') {
      const id = `T${++this.seq}`;
      const t: FakeThread = { id, name: body.name ?? 'New thread', archived: false, createdAt: this.now(), working: null };
      this.threads.set(id, t);
      this.messages.set(id, []);
      return okJson({ thread: this.apiThread(t) }, 201);
    }

    const threadMatch = path.match(/^\/group-chats\/pm_1\/threads\/([^/]+)(\/cancel)?$/);
    if (threadMatch) {
      const t = this.threads.get(decodeURIComponent(threadMatch[1]!));
      if (!t) return failJson(404, 'Thread not found');
      if (threadMatch[2]) {
        if (this.cancelMode === 'not_started') return failJson(409, 'Run has not started yet');
        if (!t.working) return failJson(400, 'Nothing running');
        return okJson({ runId: `run_of_${t.working}`, cancelled: true });
      }
      if (method === 'GET') return okJson({ thread: this.apiThread(t) });
      if (method === 'PATCH') {
        if (typeof body.name === 'string') t.name = body.name;
        if (typeof body.archived === 'boolean') t.archived = body.archived;
        return okJson({ thread: this.apiThread(t) });
      }
    }

    if (path === '/group-chats/pm_1/messages' && method === 'POST') {
      const t = this.threads.get(body.threadId);
      if (!t) return failJson(404, 'Thread not found');
      const id = `msg_${++this.seq}`;
      const m: FakeMessage = { id, senderId: 'sa_app', senderType: 'app', senderName: 'App', content: body.content, threadId: t.id, createdAt: this.now() };
      this.push(t.id, m);
      t.working = id;
      return okJson({ message: m }, 201);
    }

    if (path === '/group-chats/pm_1/messages' && method === 'GET') {
      const list = this.messages.get(query.threadId ?? '');
      if (!list) return failJson(404, 'Thread not found');
      const after = query.after;
      if (after === undefined) {
        // Newest first. An unknown cursor is ignored, as the API does: the newest page again.
        const all = [...list].reverse();
        const from = query.cursor ? all.findIndex((m) => m.id === query.cursor) + 1 : 0;
        const page = all.slice(from, from + Number(query.limit ?? 100));
        return okJson({ messages: page, nextCursor: from + page.length < all.length ? page[page.length - 1]!.id : null });
      }

      const newer = () => {
        const i = list.findIndex((m) => m.id === after);
        return i === -1 ? null : list.slice(i + 1);
      };
      if (this.pollFails) return failJson(400, this.pollFails);
      if (newer() === null) return failJson(400, 'after: message not found in this chat');
      const holdMs = Number(query.wait ?? 0) * this.msPerWaitSecond;
      if (newer()!.length === 0 && holdMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            clearTimeout(timer);
            this.waiters.delete(done);
            resolve();
          };
          const timer = setTimeout(done, holdMs);
          this.waiters.add(done);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            this.waiters.delete(done);
            reject(new DOMException('aborted', 'AbortError'));
          });
        });
      }
      const lines = newer()!;
      return okJson({ messages: [...lines].reverse(), timedOut: lines.length === 0 });
    }

    return failJson(404, `FakeHumaChatPlatform: no route for ${method} ${path}`);
  }) as typeof fetch;
}

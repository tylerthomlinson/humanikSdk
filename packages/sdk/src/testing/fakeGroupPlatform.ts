/**
 * A stateful stand-in for HumaChat group chats as an app sees them (humanikDocs
 * openapi/humachat.yaml: Make a group chat, the member calls, threads, messages with `mentions`,
 * stop with `officeId`). For the group handler's and the group hooks' tests. Not published.
 *
 * Tests drive the humi by hand: `platform.answer(groupId, threadId, humaId, { replyTo })`.
 */

export const SALES_HUMA = '3667be9f-fc84-474c-b6a0-da13d84a7a23';
export const SUPPORT_HUMA = '9a9f1b2c-f3c9-45ea-916c-dbfea17d2108';
export const APP_SA = 'sa_app';
const HUMA_NAMES: Record<string, string> = { [SALES_HUMA]: 'Sales', [SUPPORT_HUMA]: 'Support' };

interface FakeMember {
  id: string;
  memberType: 'app' | 'ai' | 'human';
  displayName: string;
  humaId?: string;
  role: 'owner' | 'member';
}

interface FakeThread {
  id: string;
  name: string;
  archived: boolean;
  createdAt: string;
  /** huma id → the message it is answering. */
  working: Map<string, string>;
}

interface FakeMessage {
  id: string;
  senderId: string;
  senderType: 'app' | 'ai' | 'human';
  senderName: string;
  content: string;
  threadId: string;
  createdAt: string;
  replyTo?: { messageId: string } | null;
  mentions?: Array<{ memberId: string; displayName: string; type: string }>;
}

interface FakeGroup {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  members: FakeMember[];
  threads: Map<string, FakeThread>;
  messages: Map<string, FakeMessage[]>;
}

export class FakeGroupPlatform {
  readonly groups = new Map<string, FakeGroup>();
  readonly calls: Array<{ method: string; path: string; body: any }> = [];
  /** Humi the key may use (huma:use). */
  usable = new Set([SALES_HUMA, SUPPORT_HUMA]);
  msPerWaitSecond = 5;
  private seq = 0;
  private clock = Date.parse('2026-12-23T10:00:00.000Z');
  private waiters = new Set<() => void>();

  private now(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  /** A huma answers in a thread, and stops working there. */
  answer(groupId: string, threadId: string, humaId: string, init: { content?: string; replyTo?: string } = {}): string {
    const g = this.groups.get(groupId)!;
    const id = `run_${String(++this.seq).padStart(8, '0')}_${humaId}`;
    this.push(g, threadId, {
      id,
      senderId: humaId,
      senderType: 'ai',
      senderName: HUMA_NAMES[humaId] ?? humaId,
      content: init.content ?? 'An answer.',
      threadId,
      createdAt: this.now(),
      replyTo: init.replyTo ? { messageId: init.replyTo } : null,
    });
    g.threads.get(threadId)!.working.delete(humaId);
    return id;
  }

  /** Groups whose member list answers 500 (to test that GET /groups still lists them, without faces). */
  failMembersOf = new Set<string>();

  /** A person joins in HumaChat itself (a person added them in the console). */
  personJoins(groupId: string, uid: string, name: string): void {
    this.groups.get(groupId)!.members.push({ id: uid, memberType: 'human', displayName: name, role: 'member' });
  }

  /** A person in the group writes in HumaChat itself (a group a person made, since 0.7.1). */
  personSays(groupId: string, threadId: string, uid: string, name: string, content: string): string {
    const g = this.groups.get(groupId)!;
    const id = `msg_${++this.seq}`;
    this.push(g, threadId, { id, senderId: uid, senderType: 'human', senderName: name, content, threadId, createdAt: this.now() });
    return id;
  }

  /** The newest message in a thread. */
  last(groupId: string, threadId: string): FakeMessage | undefined {
    return this.groups.get(groupId)?.messages.get(threadId)?.at(-1);
  }

  private push(g: FakeGroup, threadId: string, m: FakeMessage): void {
    g.messages.get(threadId)!.push(m);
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
      ...(t.working.size > 0 ? { activity: Object.fromEntries([...t.working].map(([h, m]) => [h, { messageId: m }])) } : {}),
    };
  }

  private newThread(g: FakeGroup, name: string): FakeThread {
    const t: FakeThread = { id: `T${++this.seq}`, name, archived: false, createdAt: this.now(), working: new Map() };
    g.threads.set(t.id, t);
    g.messages.set(t.id, []);
    return t;
  }

  readonly fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    this.calls.push({ method, path, body });
    const signal = init?.signal ?? undefined;
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const ok = (data: Record<string, unknown>, status = 200) =>
      new Response(JSON.stringify({ success: true, ...data }), { status, headers: { 'content-type': 'application/json' } });
    const fail = (status: number, error: string) =>
      new Response(JSON.stringify({ success: false, error }), { status, headers: { 'content-type': 'application/json' } });

    if (method === 'POST' && path === '/group-chats') {
      const members: FakeMember[] = [{ id: APP_SA, memberType: 'app', displayName: 'Test app', role: 'owner' }];
      for (const m of body.members ?? []) {
        if (m.memberType !== 'ai') return fail(400, 'An app can only add humi to a group chat (memberType "ai").');
        if (!this.usable.has(m.memberId)) return fail(400, 'You do not have access to use that huma.');
        members.push({ id: m.memberId, memberType: 'ai', humaId: m.memberId, displayName: HUMA_NAMES[m.memberId] ?? m.memberId, role: 'member' });
      }
      const g: FakeGroup = { id: `gc_${++this.seq}`, name: body.name, description: '', createdAt: this.now(), members, threads: new Map(), messages: new Map() };
      this.groups.set(g.id, g);
      return ok({ groupChat: { id: g.id, type: 'group', name: g.name, createdAt: g.createdAt } }, 201);
    }

    const m = path.match(/^\/group-chats\/([^/]+)(?:\/(members|threads|messages)(?:\/([^/]+)(?:\/(cancel))?)?)?$/);
    if (!m) return fail(404, `FakeGroupPlatform: no route for ${method} ${path}`);
    const g = this.groups.get(decodeURIComponent(m[1]!));
    if (!g) return fail(404, 'Group chat not found');
    const [, , part, id, cancel] = m;

    if (!part) {
      if (method === 'GET') return ok({ groupChat: { id: g.id, type: 'group', name: g.name, description: g.description, createdAt: g.createdAt } });
      if (method === 'PATCH') {
        if (typeof body.name === 'string') g.name = body.name;
        return ok({ groupChat: { id: g.id, type: 'group', name: g.name, description: g.description } });
      }
      if (method === 'DELETE') {
        this.groups.delete(g.id);
        return ok({});
      }
    }

    if (part === 'members') {
      if (!id && method === 'GET') return this.failMembersOf.has(g.id) ? fail(500, 'Internal server error') : ok({ members: g.members });
      if (!id && method === 'POST') {
        if (body.memberType !== 'ai') return fail(400, 'An app can only add humi to a group chat (memberType "ai").');
        if (!this.usable.has(body.memberId)) return fail(403, 'This key may not use that huma (huma:use).');
        if (g.members.some((x) => x.id === body.memberId)) return fail(400, 'Already a member of this group chat');
        const member: FakeMember = { id: body.memberId, memberType: 'ai', humaId: body.memberId, displayName: HUMA_NAMES[body.memberId] ?? body.memberId, role: 'member' };
        g.members.push(member);
        return ok({ member }, 201);
      }
      if (id && method === 'DELETE') {
        const before = g.members.length;
        g.members = g.members.filter((x) => x.id !== decodeURIComponent(id));
        return g.members.length < before ? ok({}) : fail(404, 'Member not found in this group chat');
      }
    }

    if (part === 'threads') {
      if (!id && method === 'GET') return ok({ threads: [...g.threads.values()].filter((t) => !t.archived).map((t) => this.apiThread(t)) });
      if (!id && method === 'POST') return ok({ thread: this.apiThread(this.newThread(g, body.name ?? 'New thread')) }, 201);
      const t = g.threads.get(decodeURIComponent(id!));
      if (!t) return fail(404, 'Thread not found');
      if (cancel) {
        const working = [...t.working.keys()];
        const who: string | undefined = body.officeId ?? (working.length === 1 ? working[0] : undefined);
        if (!who) return fail(400, working.length === 0 ? 'Nothing is running in this chat' : 'officeId is required when more than one employee is working');
        if (!t.working.has(who)) return fail(400, 'Nothing is running in this chat');
        t.working.delete(who);
        return ok({ runId: `run_${who}`, cancelled: true });
      }
      if (method === 'GET') return ok({ thread: this.apiThread(t) });
      if (method === 'PATCH') {
        if (typeof body.name === 'string') t.name = body.name;
        if (typeof body.archived === 'boolean') t.archived = body.archived;
        return ok({ thread: this.apiThread(t) });
      }
    }

    if (part === 'messages' && method === 'POST') {
      const t = g.threads.get(body.threadId);
      if (!t) return fail(404, 'Thread not found');
      const msg: FakeMessage = { id: `msg_${++this.seq}`, senderId: APP_SA, senderType: 'app', senderName: 'Test app', content: body.content, threadId: t.id, createdAt: this.now(), mentions: body.mentions };
      this.push(g, t.id, msg);
      const humi = g.members.filter((x) => x.memberType === 'ai').map((x) => x.id);
      for (const mention of body.mentions ?? []) {
        const woken = mention.type === 'all' ? humi : humi.filter((h) => h === mention.memberId);
        for (const h of woken) t.working.set(h, msg.id);
      }
      return ok({ message: msg }, 201);
    }

    if (part === 'messages' && method === 'GET') {
      const list = g.messages.get(url.searchParams.get('threadId') ?? '');
      if (!list) return fail(404, 'Thread not found');
      const after = url.searchParams.get('after');
      if (after === null) return ok({ messages: [...list].reverse(), nextCursor: null });
      const newer = () => {
        const i = list.findIndex((x) => x.id === after);
        return i === -1 ? null : list.slice(i + 1);
      };
      if (newer() === null) return fail(400, 'Bad cursor');
      const holdMs = Number(url.searchParams.get('wait') ?? 0) * this.msPerWaitSecond;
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
      return ok({ messages: [...lines].reverse(), timedOut: lines.length === 0 });
    }

    return fail(404, `FakeGroupPlatform: no route for ${method} ${path}`);
  }) as typeof fetch;
}

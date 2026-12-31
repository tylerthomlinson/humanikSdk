/**
 * `useHumaGroup` (docs/specs/groups.md, since 0.5.0): one group chat on screen, like a group in
 * HumaChat's console: its members, its threads, the open thread's messages from everyone in it,
 * who is working, and send with mentions.
 *
 *   const g = useHumaGroup({ api: '/api/groups', groupId });
 *   g.send('@Sales price this roof');   // mentions read from the text, or pass { mentions }
 *
 * A group is a room, not a question and an answer: other users and several humi write in it. So
 * while a thread is open the hook keeps one long-poll going and adds every new line, whoever wrote
 * it, rather than waiting for the answer to one message. Next to it a status loop reads who is
 * working: every `statusInterval` ms while a huma works (or just after a send), else every
 * `idleInterval` ms, when it also reads the threads and members again. Both pause while the tab is
 * hidden. Everything in flight is aborted on unmount and when the group or thread changes.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localFileLines, localLineId, releaseLocalFiles } from './services/localFiles.js';
import { useOlderPages } from './services/olderPages.js';
import { confirmPending, dropMessages, prependOlder } from './services/messageList.js';
import { mentionsIn } from './services/mentionsIn.js';
import { sleep } from './services/longPollLoop.js';
import { asRouteError, whenShown } from './services/tabVisibility.js';
import { groupRouteHttp } from './transport/groupRouteHttp.js';
import { isAbort } from './transport/humaRouteHttp.js';
import { HumaRouteError, type HumaDraft } from './types.js';
import type {
  GroupChatMessage,
  GroupMemberView,
  GroupMessageView,
  GroupSendOptions,
  GroupThreadView,
  UseHumaGroupOptions,
  UseHumaGroupResult,
} from './groupTypes.js';

const DEFAULT_WAIT_SECONDS = 25;
const DEFAULT_STATUS_MS = 3_000;
const DEFAULT_IDLE_MS = 30_000;
/** After a send, how long the status loop reads at `statusInterval` though no huma shows as working yet. */
const HOT_AFTER_SEND_MS = 20_000;
const FIRST_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 15_000;
const STOP_STATUSES = new Set([400, 401, 403, 404]);

/** One open thread and what it has in flight. Replaced (and aborted) when the thread changes. */
interface Session {
  groupId: string;
  threadId: string | null;
  abort: AbortController;
  /** The newest line seen, where the next poll starts. */
  cursor: string | null;
  working: string[];
  hotUntil: number;
  live: boolean;
  sending: number;
  /** Ends the status loop's current sleep. */
  wakers: Set<() => void>;
}

export function useHumaGroup(options: UseHumaGroupOptions): UseHumaGroupResult {
  const optsRef = useRef(options);
  optsRef.current = options;
  const routes = useMemo(() => groupRouteHttp(() => optsRef.current), []);
  const groupId = options.groupId;

  const [group, setGroup] = useState<{ id: string; name: string } | null>(null);
  const [members, setMembers] = useState<GroupMemberView[]>([]);
  const [threads, setThreads] = useState<GroupThreadView[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<GroupChatMessage[]>([]);
  const [working, setWorking] = useState<string[]>([]);
  const [draft, setDraft] = useState<HumaDraft | null>(null);
  const [loading, setLoading] = useState(groupId !== null);
  const [sending, setSending] = useState(0);
  const [error, setError] = useState<HumaRouteError | null>(null);

  const session = useRef<Session | null>(null);
  const groupAbort = useRef<AbortController | null>(null);

  const fail = useCallback((err: unknown) => {
    const e = asRouteError(err);
    setError(e);
    optsRef.current.onError?.(e);
  }, []);

  const onScreen = useRef(messages);
  onScreen.current = messages;
  const { hasOlder, loadingOlder, loadOlder, resetOlder } = useOlderPages<GroupMessageView>({
    read: (cursor, signal) => routes.history(session.current!.groupId, session.current!.threadId!, signal, cursor),
    add: (older) => {
      const have = new Set(onScreen.current.map((m) => m.id));
      setMessages((prev) => withAlbumAuthors(prependOlder(prev, older)));
      return older.filter((m) => !have.has(m.id)).length;
    },
    fail,
  });

  const wake = (x: Session) => {
    const all = [...x.wakers];
    x.wakers.clear();
    for (const w of all) w();
  };
  const nap = (x: Session, ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        x.wakers.delete(done);
        resolve();
      };
      x.wakers.add(done);
      // ms <= 0: no timer, only a wake (or an abort) ends the nap.
      if (ms > 0) void sleep(ms, x.abort.signal).then(done);
      x.abort.signal.addEventListener('abort', done, { once: true });
    });

  const setWorkingOf = (x: Session, ids: string[], progress: HumaDraft | null | undefined) => {
    x.working = ids;
    setWorking(ids);
    setDraft(ids.length > 0 && progress?.text ? progress : null);
  };

  /** Reads the members and threads again, quietly. */
  const reloadGroup = useCallback(
    async (g: string, signal: AbortSignal) => {
      const [info, list] = await Promise.all([routes.getGroup(g, signal), routes.listThreads(g, signal)]);
      if (signal.aborted) return;
      setGroup({ id: info.id, name: info.name });
      setMembers(info.members);
      setThreads(list);
    },
    [routes],
  );

  const receive = useCallback((x: Session, incoming: GroupMessageView[]) => {
    if (incoming.length === 0 || session.current !== x) return;
    setMessages((prev) => mergeLines(prev, incoming));
    x.cursor = incoming[incoming.length - 1]!.id;
    // A huma's line: who is working may have changed.
    if (incoming.some((m) => m.huma !== null || m.role !== 'user')) wake(x);
  }, []);

  /** The long-poll: every new line in the open thread, for as long as it is open. */
  const runLive = useCallback(
    async (x: Session) => {
      if (x.live) return;
      x.live = true;
      const signal = x.abort.signal;
      let backoff = FIRST_BACKOFF_MS;
      while (!signal.aborted && x.threadId !== null) {
        await whenShown(signal);
        if (signal.aborted) break;
        if (x.cursor === null) {
          // An empty thread: the status loop reads it again; a send sets the cursor and wakes this.
          await nap(x, 0);
          continue;
        }
        try {
          const wait = optsRef.current.wait ?? DEFAULT_WAIT_SECONDS;
          const r = await routes.poll(x.groupId, x.threadId, x.cursor, wait, signal);
          backoff = FIRST_BACKOFF_MS;
          receive(x, r.messages);
        } catch (err) {
          if (isAbort(err, signal)) break;
          if (err instanceof HumaRouteError && STOP_STATUSES.has(err.status)) {
            if (session.current === x) fail(err);
            break;
          }
          const delay = err instanceof HumaRouteError && err.retryAfter !== null ? err.retryAfter * 1000 : backoff;
          backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
          await sleep(delay, signal);
        }
      }
      x.live = false;
    },
    [routes, receive, fail],
  );

  /** Who is working, and on quiet turns the threads, members and an empty thread's lines. */
  const runWatch = useCallback(
    async (x: Session) => {
      const signal = x.abort.signal;
      while (!signal.aborted) {
        const hot = x.working.length > 0 || Date.now() < x.hotUntil;
        const idle = optsRef.current.idleInterval ?? DEFAULT_IDLE_MS;
        await nap(x, hot ? (optsRef.current.statusInterval ?? DEFAULT_STATUS_MS) : idle);
        await whenShown(signal);
        if (signal.aborted) break;
        try {
          if (x.threadId !== null) {
            const live = await routes.threadStatus(x.groupId, x.threadId, signal);
            if (signal.aborted) break;
            setWorkingOf(x, live.workingBy ?? [], live.progress);
          }
          if (!hot) {
            await reloadGroup(x.groupId, signal);
            if (x.threadId !== null && x.cursor === null) {
              const h = await routes.history(x.groupId, x.threadId, signal);
              receive(x, h.messages);
              if (x.cursor !== null) wake(x);
            }
          }
        } catch (err) {
          if (isAbort(err, signal)) break;
          // The next turn reads again; the long-poll still brings the lines.
        }
      }
    },
    [routes, reloadGroup, receive],
  );

  /** Shows another thread (or none, for a new one on the next send). */
  const open = useCallback(
    async (g: string, id: string | null) => {
      session.current?.abort.abort();
      const x: Session = { groupId: g, threadId: id, abort: new AbortController(), cursor: null, working: [], hotUntil: 0, live: false, sending: 0, wakers: new Set() };
      session.current = x;
      setThreadId(id);
      setMessages([]);
      resetOlder(null);
      setWorking([]);
      setDraft(null);
      if (id === null) return;
      const signal = x.abort.signal;
      try {
        const [h, live] = await Promise.all([
          routes.history(g, id, signal),
          routes.threadStatus(g, id, signal).catch((err) => {
            if (isAbort(err, signal)) throw err;
            return null;
          }),
        ]);
        if (session.current !== x) return;
        setMessages(mergeLines([], h.messages));
        resetOlder(h.nextCursor ?? null);
        x.cursor = h.messages[h.messages.length - 1]?.id ?? null;
        if (live) setWorkingOf(x, live.workingBy ?? [], live.progress);
      } catch (err) {
        if (session.current !== x || isAbort(err, signal)) return;
        fail(err);
        return;
      }
      void runLive(x);
      void runWatch(x);
    },
    [routes, runLive, runWatch, fail, resetOlder],
  );

  // A new group: load it, then open the thread asked for (or the newest).
  useEffect(() => {
    groupAbort.current?.abort();
    session.current?.abort.abort();
    session.current = null;
    setGroup(null);
    setMembers([]);
    setThreads([]);
    setThreadId(null);
    setMessages([]);
    resetOlder(null);
    setWorking([]);
    setDraft(null);
    setError(null);
    if (groupId === null) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    groupAbort.current = abort;
    setLoading(true);
    void (async () => {
      try {
        const [info, list] = await Promise.all([routes.getGroup(groupId, abort.signal), routes.listThreads(groupId, abort.signal)]);
        if (abort.signal.aborted) return;
        setGroup({ id: info.id, name: info.name });
        setMembers(info.members);
        setThreads(list);
        const asked = optsRef.current.threadId;
        await open(groupId, asked === undefined ? (list[0]?.id ?? null) : asked);
      } catch (err) {
        if (!isAbort(err, abort.signal)) fail(err);
      } finally {
        if (groupAbort.current === abort) setLoading(false);
      }
    })();
    return () => abort.abort();
  }, [groupId, routes, open, fail, resetOlder]);

  // Abort everything on unmount.
  useEffect(
    () => () => {
      groupAbort.current?.abort();
      session.current?.abort.abort();
    },
    [],
  );

  const select = useCallback(
    (id: string | null) => {
      if (groupId === null || session.current?.threadId === id) return;
      setError(null);
      void open(groupId, id);
    },
    [groupId, open],
  );

  const humas = useMemo(
    () => members.filter((m) => m.kind === 'huma' && m.id !== null).map((m) => ({ id: m.id as string, name: m.name })),
    [members],
  );
  const humasRef = useRef(humas);
  humasRef.current = humas;

  const send = useCallback(
    async (text: string, opts: GroupSendOptions = {}) => {
      const x = session.current;
      if (groupId === null || !x) return null;
      setError(null);
      const files = opts.files ?? [];
      if (text.trim() === '' && files.length === 0) {
        fail(new HumaRouteError({ code: 'invalid_request', message: 'The message is empty.', status: 0 }));
        return null;
      }
      const mentions = opts.mentions ?? mentionsIn(text, humasRef.current);
      const local = pendingLines(text, files);
      setMessages((prev) => [...prev, ...local]);
      setSending((n) => n + 1);
      try {
        const res = await routes.send(groupId, x.threadId ?? 'new', text, mentions, opts.page ?? optsRef.current.page, files);
        if (session.current !== x) return { threadId: res.threadId, messageId: res.messageId };
        setMessages((prev) => confirmPending(prev, local, res.messageId, res.messages ?? (res.message ? [res.message] : undefined)));
        x.hotUntil = Date.now() + HOT_AFTER_SEND_MS;
        if (x.threadId === null) {
          x.threadId = res.threadId;
          setThreadId(res.threadId);
          x.cursor = res.messageId;
          void runLive(x);
          void runWatch(x);
          void routes.listThreads(groupId, x.abort.signal).then(setThreads, () => undefined);
        } else if (x.cursor === null) {
          x.cursor = res.messageId;
        }
        wake(x);
        return { threadId: res.threadId, messageId: res.messageId };
      } catch (err) {
        if (session.current === x) {
          setMessages((prev) => dropMessages(prev, local));
          fail(err);
        }
        return null;
      } finally {
        releaseLocalFiles(local);
        setSending((n) => n - 1);
      }
    },
    [groupId, routes, runLive, runWatch, fail],
  );

  const stop = useCallback(
    async (humaId?: string) => {
      const x = session.current;
      if (groupId === null || !x || x.threadId === null) return [];
      try {
        const r = await routes.stop(groupId, x.threadId, humaId, x.abort.signal);
        wake(x);
        return r.stopped;
      } catch (err) {
        if (!isAbort(err, x.abort.signal)) fail(err);
        return null;
      }
    },
    [groupId, routes, fail],
  );

  /** Runs a change, then reads the group again. False (and `error`) on failure. */
  const change = useCallback(
    async (run: (g: string) => Promise<unknown>) => {
      if (groupId === null) return false;
      try {
        await run(groupId);
        setError(null);
        const signal = groupAbort.current?.signal ?? new AbortController().signal;
        await reloadGroup(groupId, signal).catch(() => undefined);
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    [groupId, reloadGroup, fail],
  );

  const addHuma = useCallback((humaId: string) => change((g) => routes.addHuma(g, humaId)), [change, routes]);
  const removeHuma = useCallback((humaId: string) => change((g) => routes.removeHuma(g, humaId)), [change, routes]);
  const rename = useCallback((name: string) => change((g) => routes.renameGroup(g, name)), [change, routes]);
  const renameThread = useCallback((t: string, title: string) => change((g) => routes.renameThread(g, t, title)), [change, routes]);
  const archiveThread = useCallback(
    async (t: string) => {
      const ok = await change((g) => routes.archiveThread(g, t));
      if (ok && session.current?.threadId === t) select(null);
      return ok;
    },
    [change, routes, select],
  );

  const remove = useCallback(async () => {
    if (groupId === null) return false;
    try {
      await routes.deleteGroup(groupId);
      session.current?.abort.abort();
      setGroup(null);
      setMembers([]);
      setThreads([]);
      setMessages([]);
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  }, [groupId, routes, fail]);

  const refresh = useCallback(async () => {
    if (groupId === null) return;
    try {
      await reloadGroup(groupId, groupAbort.current?.signal ?? new AbortController().signal);
    } catch (err) {
      fail(err);
    }
  }, [groupId, reloadGroup, fail]);

  return {
    group,
    members,
    humas,
    threads,
    threadId,
    select,
    messages,
    send,
    stop,
    working,
    draft,
    hasOlder,
    loadingOlder,
    loadOlder,
    addHuma,
    removeHuma,
    rename,
    remove,
    renameThread,
    archiveThread,
    refresh,
    status: loading ? 'loading' : sending > 0 ? 'sending' : 'idle',
    error,
  };
}

let localCounter = 0;

/** The user's own message before the server has it: one line for each file, the text on the first. */
function pendingLines(text: string, files: File[]): GroupChatMessage[] {
  localCounter += 1;
  const id = `local_${Date.now().toString(36)}_${localCounter}`;
  const createdAt = new Date().toISOString();
  return localFileLines(files, id).map((line, i) => ({
    id: localLineId(id, i),
    role: 'user',
    content: i === 0 ? text : '',
    createdAt,
    answers: [],
    systemLine: null,
    passedOn: null,
    stopped: false,
    author: { name: '', isYou: true },
    huma: null,
    ...line,
    pending: true,
  }));
}

/** Lines from the server: a known id replaced in place, a new one at the end. Never a duplicate. */
function mergeLines(list: GroupChatMessage[], incoming: GroupMessageView[]): GroupChatMessage[] {
  if (incoming.length === 0) return list;
  const next = list.slice();
  const at = new Map(next.map((m, i) => [m.id, i]));
  for (const m of incoming) {
    const view: GroupChatMessage = { ...m, pending: false };
    const i = at.get(m.id);
    // Only an album's first line names its writer, and a poll may bring the others without it.
    if (view.author === null && view.huma === null && view.album) {
      view.author = next[i ?? at.get(view.album.id) ?? -1]?.author ?? null;
    }
    if (i === undefined) {
      at.set(m.id, next.length);
      next.push(view);
    } else next[i] = view;
  }
  return next;
}

/** Only an album's first line names its writer: a page that ended inside an album gets it now. */
function withAlbumAuthors(list: GroupChatMessage[]): GroupChatMessage[] {
  const authors = new Map(list.filter((m) => m.author).map((m) => [m.id, m.author]));
  return list.map((m) => (m.author === null && m.huma === null && m.album ? { ...m, author: authors.get(m.album.id) ?? null } : m));
}

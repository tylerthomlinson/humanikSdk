/**
 * `useHumaChat` (spec 6.1): one thread's messages, send, stop and status, over the route
 * handler's routes (`@humanikio/sdk/server`, spec 5.2).
 *
 *   const { messages, send, stop, status, error, threadId } = useHumaChat({ api: '/api/huma' });
 *
 * The flow: load the history (and, if the huma is still working there, resume waiting) → `send`
 * shows the user's message at once under a temporary id, swaps in the stored id, then
 * long-polls until a line answers it (matched by `answers`, never by position) → `stop` asks
 * the server to stop; the cut-short answer arrives with `stopped: true`. Everything in flight
 * is aborted on unmount and when `threadId` changes.
 *
 * While a message waits, a second loop reads the thread's status every `draftInterval` ms for
 * the huma's text so far (`draft`, since 0.4.0). The long-poll only wakes for new messages, not
 * for text the huma is still writing. Past `answerTimeout` the hook reports `answer_timeout` but
 * keeps waiting: the same loop asks once a minute, and when the huma is no longer working it
 * reads the thread, which shows the answer if it came.
 *
 * With nothing waiting, a third loop follows the thread for `followFor` ms after the last line
 * (since 0.7.0): a huma that asks another huma answers once to say so, and posts the real answer
 * minutes later, naming no message. A send stops that loop first and never moves the read position
 * past lines not read yet.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tabHidden, whenShown } from './services/tabVisibility.js';
import { stopAnswer } from './actions/stopAnswer.js';
import { longPollLoop, sleep } from './services/longPollLoop.js';
import { releaseLocalFiles } from './services/localFiles.js';
import { useOlderPages } from './services/olderPages.js';
import { confirmPending, dropMessages, mergeMessages, pendingMessages, prependOlder, settleWaiting, unansweredUserMessage } from './services/messageList.js';
import { humaRouteHttp, isAbort } from './transport/humaRouteHttp.js';
import {
  HumaRouteError,
  type HumaChatMessage,
  type HumaDraft,
  type HumaChatStatus,
  type MessageView,
  type SendOptions,
  type SendResult,
  type StopResult,
  type UseHumaChatOptions,
  type UseHumaChatResult,
} from './types.js';

const DEFAULT_WAIT_SECONDS = 25;
/** Two hours: the longest a huma's run can last. A 10-minute default gave up on answers still coming. */
const DEFAULT_ANSWER_TIMEOUT_MS = 2 * 60 * 60_000;
const DEFAULT_DRAFT_INTERVAL_MS = 3_000;
/** How often `working` is checked when drafts are off (`draftInterval: 0`). */
const BUSY_CHECK_MS = 5_000;
/** Past the answer limit: how often to ask whether the huma is still working (or `answerTimeout`, if shorter). */
const LATE_CHECK_MS = 60_000;

/** How long to keep reading an open thread after its last line: longer than most humi take to answer each other. */
const DEFAULT_FOLLOW_MS = 15 * 60_000;

/** What one thread on screen has in flight. Replaced (and its signal aborted) on a thread change. */
interface Session {
  threadId: string | null;
  /** Bumped on every thread change and on unmount; work from an older epoch changes nothing. */
  epoch: number;
  abort: AbortController;
  loading: boolean;
  sending: number;
  stopping: boolean;
  /** The user's messages still waiting for an answer. */
  waiting: Set<string>;
  /** Those of them the loop has not read back from the thread yet: lines read before them are older. */
  unread: Set<string>;
  /** Every line read from the thread so far. */
  seen: Set<string>;
  /** Answers already passed to onAnswer, and the lines loaded with the thread, which are not news. */
  reported: Set<string>;
  polling: boolean;
  /** The status loop (draft, and the checks past the limit) is running. */
  watching: boolean;
  /** Past `answerTimeout` with messages still waiting: no long-poll, a check once a minute. */
  late: boolean;
  /** The huma is working here with none of this user's messages waiting (status `working`). */
  busy: boolean;
  /** The loop that watches `busy` work until it ends is running. */
  busyWatching: boolean;
  /** The loop that reads the thread while nothing waits, or null. Aborted by a send. */
  following: AbortController | null;
  /** Epoch ms after which that loop ends. */
  followUntil: number;
  /** The newest line seen, where a new poll starts. */
  cursor: string | null;
  deadline: number;
  /** A thread made by `send` to `new`: when the caller passes it as `threadId`, nothing reloads. */
  adopted: string | null;
  /** A send to `new` in flight, so a second send waits for the thread instead of making another. */
  creating: Promise<unknown> | null;
}

export function useHumaChat(options: UseHumaChatOptions): UseHumaChatResult {
  const optsRef = useRef(options);
  optsRef.current = options;
  const routes = useMemo(() => humaRouteHttp(() => optsRef.current), []);

  const requested = options.threadId ?? null;
  const [threadId, setThreadId] = useState<string | null>(requested);
  const [messages, setMessages] = useState<HumaChatMessage[]>([]);
  const [status, setStatus] = useState<HumaChatStatus>(requested ? 'loading' : 'idle');
  const [error, setError] = useState<HumaRouteError | null>(null);
  const [draft, setDraft] = useState<HumaDraft | null>(null);

  const session = useRef<Session>({
    threadId: requested,
    epoch: 0,
    abort: new AbortController(),
    loading: false,
    sending: 0,
    stopping: false,
    waiting: new Set(),
    unread: new Set(),
    seen: new Set(),
    reported: new Set(),
    polling: false,
    watching: false,
    late: false,
    busy: false,
    busyWatching: false,
    cursor: null,
    deadline: 0,
    adopted: null,
    creating: null,
    following: null,
    followUntil: 0,
  });

  const sync = useCallback(() => {
    const x = session.current;
    setStatus(
      x.loading
        ? 'loading'
        : x.stopping
          ? 'stopping'
          : x.sending > 0
            ? 'sending'
            : x.waiting.size > 0
              ? 'waiting'
              : x.busy
                ? 'working'
                : 'idle',
    );
  }, []);

  const fail = useCallback((err: unknown) => {
    const e = asRouteError(err);
    setError(e);
    optsRef.current.onError?.(e);
  }, []);

  const onScreen = useRef(messages);
  onScreen.current = messages;
  const { hasOlder, loadingOlder, loadOlder, resetOlder } = useOlderPages<MessageView>({
    read: (cursor, signal) => routes.history(session.current.threadId!, signal, cursor),
    add: (older) => {
      const have = new Set(onScreen.current.map((m) => m.id));
      // Old lines are not news: they end no wait and are not given to `onAnswer`.
      for (const m of older) {
        session.current.seen.add(m.id);
        session.current.reported.add(m.id);
      }
      setMessages((prev) => prependOlder(prev, older));
      return older.filter((m) => !have.has(m.id)).length;
    },
    fail,
  });

  /** The chat was cleared: its old lines go. A line still being sent stays; the rest is read again. */
  const onCleared = useCallback(() => {
    setMessages((prev) => prev.filter((m) => m.pending));
    resetOlder(null);
  }, [resetOlder]);

  /** New lines from a poll: show them, settle the waits they answer, report each answer once. */
  const receive = useCallback(
    (x: Session, incoming: MessageView[]) => {
      setMessages((prev) => mergeMessages(prev, incoming));
      const newest = incoming[incoming.length - 1];
      if (newest) x.cursor = newest.id;
      for (const m of incoming) {
        const isNew = !x.seen.has(m.id);
        x.seen.add(m.id);
        x.unread.delete(m.id);
        if ((settleWaiting(x.waiting, m, x.unread, isNew) || m.passedOn) && !x.reported.has(m.id)) {
          x.reported.add(m.id);
          optsRef.current.onAnswer?.({ ...m, pending: false });
        }
      }
      if (x.waiting.size === 0) {
        x.stopping = false;
        x.late = false;
        setDraft(null);
      }
      sync();
    },
    [sync],
  );

  /**
   * Reads the open thread while nothing waits, until `followFor` ms after its last line. Quiet: a
   * refusal (400, 401, 403, 404) ends it and is not reported, since the user asked for nothing;
   * anything else is tried again until then.
   */
  const ensureFollowing = useCallback(
    (x: Session, extend = false) => {
      const followFor = optsRef.current.followFor ?? DEFAULT_FOLLOW_MS;
      if (extend) x.followUntil = Date.now() + followFor;
      if (x.following || x.polling || x.threadId === null || x.cursor === null) return;
      if (x.waiting.size > 0 || x.sending > 0 || Date.now() >= x.followUntil) return;
      const own = new AbortController();
      const end = () => own.abort();
      x.abort.signal.addEventListener('abort', end, { once: true });
      x.following = own;
      const epoch = x.epoch;
      longPollLoop({
        routes,
        threadId: x.threadId,
        after: x.cursor,
        wait: optsRef.current.wait ?? DEFAULT_WAIT_SECONDS,
        signal: own.signal,
        waiting: () => (Date.now() < x.followUntil ? 1 : 0),
        deadline: () => Infinity,
        before: () => whenShown(own.signal),
        onCleared,
        onMessages: (incoming) => {
          if (x.epoch !== epoch || own.signal.aborted) return;
          if (incoming.some((m) => !x.seen.has(m.id))) x.followUntil = Date.now() + (optsRef.current.followFor ?? DEFAULT_FOLLOW_MS);
          receive(x, incoming);
        },
      })
        .catch(() => undefined)
        .finally(() => {
          x.abort.signal.removeEventListener('abort', end);
          if (x.following === own) x.following = null;
        });
    },
    [routes, receive, onCleared],
  );

  /**
   * Starts the status loop unless one is running: the draft every `draftInterval` ms, then once a
   * minute past the limit until the huma is no longer working. Never throws.
   */
  const ensureWatching = useCallback(
    (x: Session) => {
      const every = () =>
        x.late
          ? Math.min(LATE_CHECK_MS, optsRef.current.answerTimeout ?? DEFAULT_ANSWER_TIMEOUT_MS)
          : optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS;
      if (x.watching || x.threadId === null || x.waiting.size === 0 || every() <= 0) return;
      x.watching = true;
      const epoch = x.epoch;
      const signal = x.abort.signal;
      const threadId = x.threadId;
      const current = () => x.epoch === epoch && !signal.aborted && x.waiting.size > 0;
      void (async () => {
        while (current() && every() > 0) {
          await sleep(every(), signal);
          if (!current()) break;
          let live: Awaited<ReturnType<typeof routes.threadStatus>>;
          try {
            live = await routes.threadStatus(threadId, signal);
          } catch {
            continue; // the next turn asks again; the long-poll still brings the answer
          }
          if (!current()) break;
          if (live.progress?.text && (optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS) > 0) setDraft(live.progress);
          if (x.late && live.status === 'idle') {
            // The huma is done: read the thread, which settles the wait if its answer is there.
            try {
              const history = await routes.history(threadId, signal);
              if (x.epoch === epoch) receive(x, history.messages);
            } catch {
              continue;
            }
            if (x.epoch !== epoch) break;
            if (x.waiting.size === 0) setError(null);
            else {
              // Done with no answer for these messages in the thread: stop waiting.
              x.waiting.clear();
              x.late = false;
              setDraft(null);
              sync();
            }
            break;
          }
        }
        if (x.epoch !== epoch) return;
        x.watching = false;
        if (x.waiting.size === 0) ensureFollowing(x, true);
      })();
    },
    [routes, receive, sync, ensureFollowing],
  );

  /**
   * The huma is working in this thread on something none of this user's messages wait for (a
   * schedule, another caller): show `working` and the draft, check the status every
   * `draftInterval` ms (5 s when drafts are off), and when the work ends, read the thread so its
   * new lines show. Never throws.
   */
  const ensureBusyWatch = useCallback(
    (x: Session) => {
      if (x.busyWatching || x.threadId === null || !x.busy) return;
      x.busyWatching = true;
      const epoch = x.epoch;
      const signal = x.abort.signal;
      const threadId = x.threadId;
      const drafts = () => (optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS) > 0;
      const every = () => (drafts() ? (optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS) : BUSY_CHECK_MS);
      const current = () => x.epoch === epoch && !signal.aborted && x.busy;
      void (async () => {
        while (current()) {
          await sleep(every(), signal);
          if (!current()) break;
          let live: Awaited<ReturnType<typeof routes.threadStatus>>;
          try {
            live = await routes.threadStatus(threadId, signal);
          } catch {
            continue;
          }
          if (!current()) break;
          if (live.status !== 'idle') {
            if (x.waiting.size === 0 && live.progress?.text && drafts()) setDraft(live.progress);
            continue;
          }
          try {
            const history = await routes.history(threadId, signal);
            if (x.epoch !== epoch) break;
            x.busy = false;
            if (x.waiting.size === 0) setDraft(null);
            receive(x, history.messages);
          } catch {
            continue;
          }
          break;
        }
        if (x.epoch !== epoch) return;
        x.busyWatching = false;
        ensureFollowing(x, true);
      })();
    },
    [routes, receive, ensureFollowing],
  );

  /** Starts the long-poll loop unless one is running. */
  const ensurePolling = useCallback(
    (x: Session) => {
      if (x.polling || x.late || x.threadId === null || x.cursor === null || x.waiting.size === 0) return;
      x.polling = true;
      const epoch = x.epoch;
      const signal = x.abort.signal;
      longPollLoop({
        routes,
        threadId: x.threadId,
        after: x.cursor,
        wait: optsRef.current.wait ?? DEFAULT_WAIT_SECONDS,
        signal,
        waiting: () => x.waiting.size,
        deadline: () => x.deadline,
        onCleared,
        onMessages: (incoming) => {
          if (x.epoch === epoch) receive(x, incoming);
        },
      })
        .catch((err) => {
          if (x.epoch !== epoch || isAbort(err, signal)) return;
          if (err instanceof HumaRouteError && err.code === 'answer_timeout') {
            // The answer can still come: report the limit, keep waiting, check once a minute.
            x.late = true;
            fail(err);
            ensureWatching(x);
            return;
          }
          x.waiting.clear();
          x.stopping = false;
          setDraft(null);
          fail(err);
        })
        .finally(() => {
          if (x.epoch !== epoch) return;
          x.polling = false;
          // A send that landed while the loop was ending still needs its answer.
          if (x.waiting.size > 0 && !signal.aborted) ensurePolling(x);
          else if (!signal.aborted) ensureFollowing(x, true);
          sync();
        });
    },
    [routes, receive, onCleared, fail, sync, ensureWatching, ensureFollowing],
  );

  /** Shows another thread (or none): aborts what is in flight, loads the history. */
  const switchTo = useCallback(
    async (id: string | null) => {
      const prev = session.current;
      prev.abort.abort();
      const x: Session = {
        threadId: id,
        epoch: prev.epoch + 1,
        abort: new AbortController(),
        loading: id !== null,
        sending: 0,
        stopping: false,
        waiting: new Set(),
        unread: new Set(),
        seen: new Set(),
        reported: new Set(),
        polling: false,
        watching: false,
        late: false,
        busy: false,
        busyWatching: false,
        cursor: null,
        deadline: 0,
        adopted: null,
        creating: null,
        following: null,
        followUntil: 0,
      };
      session.current = x;
      setThreadId(id);
      setMessages([]);
      resetOlder(null);
      setError(null);
      setDraft(null);
      sync();
      if (id === null) return;

      const signal = x.abort.signal;
      try {
        const [history, live] = await Promise.all([
          routes.history(id, signal),
          // The live status only decides whether to resume a wait; the history still shows without it.
          routes.threadStatus(id, signal).catch((err) => {
            if (isAbort(err, signal)) throw err;
            return null;
          }),
        ]);
        if (session.current !== x) return;
        setMessages((list) => mergeMessages(list, history.messages));
        resetOlder(history.nextCursor ?? null);
        x.loading = false;
        for (const m of history.messages) {
          x.seen.add(m.id);
          x.reported.add(m.id);
        }
        const newest = history.messages[history.messages.length - 1];
        if (newest) x.cursor ??= newest.id;
        if (live && live.status !== 'idle') {
          const open = unansweredUserMessage(history.messages);
          // Is the work for that message? An older handler does not say (no ids): assume it is.
          const forIds = live.workingOn || live.queued ? [...(live.workingOn ?? []), ...(live.queued ?? [])] : null;
          if (open && newest && (forIds === null || forIds.includes(open.id))) {
            // The huma is still answering here (the page was reloaded mid-answer): wait again.
            x.waiting.add(open.id);
            x.cursor = newest.id;
            x.deadline = Date.now() + (optsRef.current.answerTimeout ?? DEFAULT_ANSWER_TIMEOUT_MS);
            if (live.progress?.text && (optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS) > 0) setDraft(live.progress);
            ensurePolling(x);
            ensureWatching(x);
          } else {
            // Working, but not on a message of this user's here (a schedule, another caller): `working`.
            x.busy = true;
            if (live.progress?.text && (optsRef.current.draftInterval ?? DEFAULT_DRAFT_INTERVAL_MS) > 0) setDraft(live.progress);
            ensureBusyWatch(x);
          }
        }
        ensureFollowing(x, true);
        sync();
      } catch (err) {
        if (session.current !== x || isAbort(err, signal)) return;
        x.loading = false;
        sync();
        fail(err);
      }
    },
    [routes, ensurePolling, ensureWatching, ensureBusyWatch, ensureFollowing, fail, sync, resetOlder],
  );

  // Load on mount and whenever the caller passes another thread.
  useEffect(() => {
    const x = session.current;
    if (requested !== null && requested === x.adopted) {
      // The caller is following the thread `send` just made: it is already on screen.
      x.adopted = null;
      return;
    }
    void switchTo(requested);
  }, [requested, switchTo]);

  // Shown again after being hidden: the thread may have new lines, so read on for a while.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onChange = () => {
      if (!tabHidden()) ensureFollowing(session.current, true);
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [ensureFollowing]);

  // Abort everything on unmount.
  useEffect(
    () => () => {
      const x = session.current;
      x.abort.abort();
      x.epoch += 1;
    },
    [],
  );

  const send = useCallback(
    async (text: string, opts: SendOptions = {}): Promise<SendResult | null> => {
      setError(null);
      const files = opts.files ?? [];
      if (text.trim() === '' && files.length === 0) {
        fail(new HumaRouteError({ code: 'invalid_request', message: 'The message is empty.', status: 0 }));
        return null;
      }
      let x = session.current;
      // A second send while the first is still making the thread goes to that thread.
      if (x.threadId === null && x.creating) await x.creating.catch(() => undefined);
      if (session.current !== x) x = session.current;

      const target = x.threadId;
      const local = pendingMessages(text, files);
      setMessages((prev) => [...prev, ...local]);
      x.sending += 1;
      // One reader at a time: the wait below reads on from the same place.
      x.following?.abort();
      x.following = null;
      sync();

      // No abort signal: a send that may have reached the server is never cancelled or retried.
      const request = routes.send(target ?? 'new', text, opts.page ?? optsRef.current.page, files);
      if (target === null) x.creating = request;
      try {
        const res = await request;
        if (session.current !== x) return res; // the user moved on; that thread is not on screen
        x.sending -= 1;
        if (target === null) {
          x.threadId = res.threadId;
          x.adopted = res.threadId;
          x.creating = null;
          setThreadId(res.threadId);
        }
        setMessages((prev) => confirmPending(prev, local, res.messageId, res.messages));
        x.waiting.add(res.messageId);
        if (x.cursor !== null && !x.seen.has(res.messageId)) x.unread.add(res.messageId);
        x.deadline = Date.now() + (optsRef.current.answerTimeout ?? DEFAULT_ANSWER_TIMEOUT_MS);
        // A new message waits again in the ordinary way, the earlier late ones with it. The read
        // position stays where it was, so a line posted before this message (a late answer, an
        // answer passed on from another huma) is still read. Only a new thread has none.
        x.late = false;
        x.cursor ??= res.messageId;
        ensurePolling(x);
        ensureWatching(x);
        sync();
        return res;
      } catch (err) {
        if (session.current === x) {
          x.sending -= 1;
          if (target === null) x.creating = null;
          setMessages((prev) => dropMessages(prev, local));
          ensureFollowing(x);
          sync();
          fail(err);
        }
        return null;
      } finally {
        releaseLocalFiles(local);
      }
    },
    [routes, ensurePolling, ensureWatching, ensureFollowing, fail, sync],
  );

  const stop = useCallback(async (): Promise<StopResult | null> => {
    const x = session.current;
    if (x.threadId === null) return { stopped: false };
    x.stopping = true;
    sync();
    try {
      const res = await stopAnswer(routes, x.threadId, x.abort.signal);
      if (session.current !== x) return res;
      // Stopped: keep `stopping` until the cut-short answer arrives and ends the wait.
      if (!res.stopped || x.waiting.size === 0) x.stopping = false;
      sync();
      return res;
    } catch (err) {
      if (session.current !== x || isAbort(err, x.abort.signal)) return null;
      x.stopping = false;
      sync();
      fail(err);
      return null;
    }
  }, [routes, fail, sync]);

  return { messages, send, stop, status, error, threadId, draft, hasOlder, loadingOlder, loadOlder };
}

function asRouteError(err: unknown): HumaRouteError {
  if (err instanceof HumaRouteError) return err;
  return new HumaRouteError({
    code: 'network_error',
    message: err instanceof Error ? err.message : 'The chat server could not be reached.',
    status: 0,
  });
}

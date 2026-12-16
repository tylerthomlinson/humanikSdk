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
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stopAnswer } from './actions/stopAnswer.js';
import { longPollLoop } from './services/longPollLoop.js';
import { confirmPending, dropMessage, mergeMessages, pendingMessage, settleWaiting, unansweredUserMessage } from './services/messageList.js';
import { humaRouteHttp, isAbort } from './transport/humaRouteHttp.js';
import {
  HumaRouteError,
  type HumaChatMessage,
  type HumaChatStatus,
  type MessageView,
  type SendOptions,
  type SendResult,
  type StopResult,
  type UseHumaChatOptions,
  type UseHumaChatResult,
} from './types.js';

const DEFAULT_WAIT_SECONDS = 25;
const DEFAULT_ANSWER_TIMEOUT_MS = 10 * 60_000;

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
  /** Answers already passed to onAnswer. */
  reported: Set<string>;
  polling: boolean;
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

  const session = useRef<Session>({
    threadId: requested,
    epoch: 0,
    abort: new AbortController(),
    loading: false,
    sending: 0,
    stopping: false,
    waiting: new Set(),
    reported: new Set(),
    polling: false,
    cursor: null,
    deadline: 0,
    adopted: null,
    creating: null,
  });

  const sync = useCallback(() => {
    const x = session.current;
    setStatus(
      x.loading ? 'loading' : x.stopping ? 'stopping' : x.sending > 0 ? 'sending' : x.waiting.size > 0 ? 'waiting' : 'idle',
    );
  }, []);

  const fail = useCallback((err: unknown) => {
    const e = asRouteError(err);
    setError(e);
    optsRef.current.onError?.(e);
  }, []);

  /** New lines from a poll: show them, settle the waits they answer, report each answer once. */
  const receive = useCallback(
    (x: Session, incoming: MessageView[]) => {
      setMessages((prev) => mergeMessages(prev, incoming));
      const newest = incoming[incoming.length - 1];
      if (newest) x.cursor = newest.id;
      for (const m of incoming) {
        if (settleWaiting(x.waiting, m) && !x.reported.has(m.id)) {
          x.reported.add(m.id);
          optsRef.current.onAnswer?.({ ...m, pending: false });
        }
      }
      if (x.waiting.size === 0) x.stopping = false;
      sync();
    },
    [sync],
  );

  /** Starts the long-poll loop unless one is running. */
  const ensurePolling = useCallback(
    (x: Session) => {
      if (x.polling || x.threadId === null || x.cursor === null || x.waiting.size === 0) return;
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
        onMessages: (incoming) => {
          if (x.epoch === epoch) receive(x, incoming);
        },
      })
        .catch((err) => {
          if (x.epoch !== epoch || isAbort(err, signal)) return;
          x.waiting.clear();
          x.stopping = false;
          fail(err);
        })
        .finally(() => {
          if (x.epoch !== epoch) return;
          x.polling = false;
          // A send that landed while the loop was ending still needs its answer.
          if (x.waiting.size > 0 && !signal.aborted) ensurePolling(x);
          sync();
        });
    },
    [routes, receive, fail, sync],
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
        reported: new Set(),
        polling: false,
        cursor: null,
        deadline: 0,
        adopted: null,
        creating: null,
      };
      session.current = x;
      setThreadId(id);
      setMessages([]);
      setError(null);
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
        x.loading = false;
        const newest = history.messages[history.messages.length - 1];
        if (newest) x.cursor ??= newest.id;
        if (live && live.status !== 'idle') {
          // The huma is still answering here (the page was reloaded mid-answer): wait again.
          const open = unansweredUserMessage(history.messages);
          if (open && newest) {
            x.waiting.add(open.id);
            x.cursor = newest.id;
            x.deadline = Date.now() + (optsRef.current.answerTimeout ?? DEFAULT_ANSWER_TIMEOUT_MS);
            ensurePolling(x);
          }
        }
        sync();
      } catch (err) {
        if (session.current !== x || isAbort(err, signal)) return;
        x.loading = false;
        sync();
        fail(err);
      }
    },
    [routes, ensurePolling, fail, sync],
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
      if (text.trim() === '') {
        fail(new HumaRouteError({ code: 'invalid_request', message: 'The message is empty.', status: 0 }));
        return null;
      }
      let x = session.current;
      // A second send while the first is still making the thread goes to that thread.
      if (x.threadId === null && x.creating) await x.creating.catch(() => undefined);
      if (session.current !== x) x = session.current;

      const target = x.threadId;
      const local = pendingMessage(text);
      setMessages((prev) => [...prev, local]);
      x.sending += 1;
      sync();

      // No abort signal: a send that may have reached the server is never cancelled or retried.
      const request = routes.send(target ?? 'new', text, opts.page ?? optsRef.current.page);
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
        setMessages((prev) => confirmPending(prev, local.id, res.messageId));
        x.waiting.add(res.messageId);
        x.deadline = Date.now() + (optsRef.current.answerTimeout ?? DEFAULT_ANSWER_TIMEOUT_MS);
        if (!x.polling) x.cursor = res.messageId;
        ensurePolling(x);
        sync();
        return res;
      } catch (err) {
        if (session.current === x) {
          x.sending -= 1;
          if (target === null) x.creating = null;
          setMessages((prev) => dropMessage(prev, local.id));
          sync();
          fail(err);
        }
        return null;
      }
    },
    [routes, ensurePolling, fail, sync],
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

  return { messages, send, stop, status, error, threadId };
}

function asRouteError(err: unknown): HumaRouteError {
  if (err instanceof HumaRouteError) return err;
  return new HumaRouteError({
    code: 'network_error',
    message: err instanceof Error ? err.message : 'The chat server could not be reached.',
    status: 0,
  });
}

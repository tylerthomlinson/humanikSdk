/**
 * One huma's chats for the signed-in person, and the one on screen: `useHumaThreads` and
 * `useHumaChat` joined. Opens on the remembered chat if the person still has it, else the latest.
 * "New chat" clears the screen, and the first message makes the chat.
 */

import { useEffect, useRef, useState } from 'react';
import type { HumaChatMessage, HumaHeaders, PageContext, UseHumaChatResult, UseHumaThreadsResult } from '../../types.js';
import { useHumaChat } from '../../useHumaChat.js';
import { useHumaThreads } from '../../useHumaThreads.js';
import type { EmbeddedHuma } from '../types.js';

export type ChatConnection = 'checking' | 'connected' | 'not_connected' | 'unreachable';

export interface EmbeddedChat {
  connection: ChatConnection;
  chat: UseHumaChatResult;
  list: UseHumaThreadsResult;
  /** The chat on screen; null is a new one. */
  threadId: string | null;
  /** The huma is answering here, or works in any of the person's chats with it. */
  working: boolean;
  /** False when the message was refused (`chat.error` says why). */
  send: (text: string, files?: File[]) => Promise<boolean>;
  select: (threadId: string) => void;
  startNew: () => void;
}

/** The handler's own code, and the one an app may answer for a huma it has not set up. */
const NOT_CONNECTED = new Set(['not_configured', 'huma_not_configured']);

export function useEmbeddedChat(o: {
  huma: EmbeddedHuma;
  headers?: HumaHeaders;
  fetch?: typeof fetch;
  page?: PageContext;
  initialThreadId?: string | null;
  onThreadChange?: (threadId: string | null) => void;
  onWorking?: (working: boolean) => void;
  onAnswer?: (message: HumaChatMessage) => void;
}): EmbeddedChat {
  const route = { api: o.huma.api, headers: o.headers, fetch: o.fetch };
  const list = useHumaThreads(route);
  const connection: ChatConnection = list.error
    ? NOT_CONNECTED.has(list.error.code) ? 'not_connected' : 'unreachable'
    : list.status === 'loading' && list.threads.length === 0 ? 'checking' : 'connected';

  /** undefined = not chosen yet, null = a new chat. */
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  // The first list decides the chat, once: a list read later must not move the person to another.
  const first = list.threads.find((t) => t.id === o.initialThreadId)?.id ?? list.threads[0]?.id ?? null;
  const settled = connection === 'connected';
  useEffect(() => {
    if (settled) setChosen((now) => (now === undefined ? first : now));
  }, [settled, first]);
  const threadId = chosen === undefined ? (settled ? first : null) : chosen;

  const chat = useHumaChat({ ...route, threadId, onAnswer: o.onAnswer });

  const callbacks = useRef(o);
  callbacks.current = o;
  useEffect(() => {
    if (chosen !== undefined) callbacks.current.onThreadChange?.(chosen);
  }, [chosen]);

  // The open chat speaks for itself: the list is read every 10 s, so it says "working" after the answer.
  const working = ['sending', 'waiting', 'stopping', 'working'].includes(chat.status) || list.threads.some((t) => t.id !== threadId && t.status !== 'idle');
  // Said only once it is known. While the list or the chat loads, "not working" would be a guess,
  // and the dock drops a chat that is not working.
  const known = connection !== 'checking' && (connection !== 'connected' || (chosen !== undefined && chat.threadId === threadId && chat.status !== 'loading'));
  useEffect(() => {
    if (known) callbacks.current.onWorking?.(working);
  }, [known, working]);

  return {
    connection,
    chat,
    list,
    threadId,
    working,
    send: async (text, files) => {
      if (!settled) return false;
      const wasNew = threadId === null;
      const sent = await chat.send(text, { files, page: callbacks.current.page ?? { path: window.location.pathname } });
      // The new chat's id comes from the send, never from `chat.threadId`: for one render after
      // "New chat" that still names the chat before it.
      if (sent && wasNew) {
        setChosen((now) => (now === null || now === undefined ? sent.threadId : now));
        void list.refresh();
      }
      return sent !== null;
    },
    select: setChosen,
    startNew: () => setChosen(null),
  };
}

/**
 * Public types of @humanikio/sdk (spec docs/specs/v1.md sections 4.1 to 4.4). These are the
 * contract: changing a name or shape here is a semver decision (docs/releasing.md).
 */

export interface ClientOptions {
  /** Default: HUMANIK_API_KEY. A service account key, `hsk_….hss_…`. */
  apiKey?: string;
  /** Default: HUMANIK_WORKSPACE_ID. */
  workspaceId?: string;
  /** Default: HUMANIK_BASE_URL, then https://api.humanik.io/api/v1. */
  baseURL?: string;
  /** Milliseconds per request. Default 60 000. Long-polls are given their wait plus 15 s. */
  timeout?: number;
  /** Retries after the first try. Default 2. Sends retry only on 429. */
  maxRetries?: number;
  /** A custom fetch. Default: the global one. */
  fetch?: typeof fetch;
  /** Headers added to every request. */
  defaultHeaders?: Record<string, string>;
}

/** The last argument of every call. */
export interface RequestOptions {
  signal?: AbortSignal;
  /** Sent as X-Request-ID. Default: a new UUID. */
  requestId?: string;
  /** Milliseconds, for this call only. */
  timeout?: number;
}

/** Who wrote a message. The API's `ai` is `huma` here; `user` (a staff member) is `human`. */
export type MessageAuthor = 'app' | 'huma' | 'human' | 'agent';

export interface SystemLine {
  kind: 'run_not_started' | 'run_failed';
  /** For example `huma_busy`, `timeout`. More can be added: handle unknown ones. */
  code: string;
}

/** An answer another huma gave, passed on to this thread by the huma that asked it. */
export interface PassedOn {
  /** The name of the huma that answered. */
  from: string;
  /** False when the line says the answer could not be passed on, so it is not the answer. */
  delivered: boolean;
}

/** The file on a message. */
export interface Attachment {
  /** A signed link to the file. Anyone who has it can open the file until it expires. */
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  kind: 'image' | 'video' | 'audio' | 'file';
}

/** Several files sent together: each is its own message, and they share `id`. */
export interface Album {
  /** The id of the album's first message, the one that holds the text. */
  id: string;
  /** The file's place, from 0. Order by it: an album's messages have the same time. */
  index: number;
  size: number;
}

/** A file to send: a `File`, or its bytes with a name. */
export type FileInput = File | { name: string; data: Blob | ArrayBuffer | Uint8Array; type?: string };

export interface Message {
  id: string;
  threadId: string;
  from: MessageAuthor;
  senderName: string;
  content: string;
  createdAt: string;
  /** The messages this one answers (`replyTo` and `answersMessageIds`). Empty if not an answer. */
  answers: string[];
  /** Set on a line the platform posted, not words the huma wrote. */
  systemLine: SystemLine | null;
  /**
   * Set when the huma asked another huma for help and this is what came of it. It comes after the
   * answer to the user's message, which only said that it asked, and has no `answers`.
   */
  passedOn: PassedOn | null;
  /** The answer was cut short by `threads.stop()`; `content` is what was written by then. */
  stopped: boolean;
  /** The file on this message, or null. Since 0.10.0. */
  attachment: Attachment | null;
  /** Set when the file was sent together with others. Since 0.10.0. */
  album: Album | null;
  /** The API's object, for fields outside this contract. */
  raw: unknown;
}

export interface WaitOptions {
  /** Milliseconds. Default 2 hours, the longest a huma's run can last. */
  timeout?: number;
  signal?: AbortSignal;
}

export interface SentMessage extends Message {
  /** Every message the send made: one, or one for each file of an album, in order. Since 0.10.0. */
  messages: Message[];
  /** Waits for the huma's answer to this message. */
  waitForAnswer(opts?: WaitOptions): Promise<Answer>;
}

export type Answer =
  | { outcome: 'answered'; message: Message }
  | { outcome: 'stopped'; message: Message }
  | { outcome: 'failed'; message: Message; code: string }
  | { outcome: 'not_started'; message: Message; code: string };

export type ThreadStatus = 'idle' | 'working' | 'queued';

export interface Thread {
  id: string;
  name: string;
  archived: boolean;
  createdAt: string | null;
  lastMessageAt: string | null;
  /** From the thread's `activity` and `queue`. Only `threads.get()` returns them filled in. */
  status: ThreadStatus;
  /** Ids of the messages the huma is answering now. */
  workingOn: string[];
  /**
   * Who is working now: each huma's id (an office's id for a huma that runs on an office). In a
   * direct message at most one; in a group chat, every huma busy in this thread. Since 0.7.0.
   */
  workingBy: string[];
  /** Ids of the messages waiting, in order. */
  queued: string[];
  /**
   * What the huma has written so far in the work running now, or null (nothing written yet, nothing
   * running, or a huma on an office). Only `threads.get()` fills it in. The answer holds this text
   * and anything written after it.
   */
  progress: ThreadProgress | null;
  raw: unknown;
}

/** A huma's text so far (`Thread.progress`). */
export interface ThreadProgress {
  /** Every step written so far, with a blank line between steps. */
  text: string;
  /** When the text last changed, ISO 8601. */
  updatedAt: string;
}

/**
 * Who a group message wakes: a member's id (a huma's id), `{ id, name }` to name it in the huma's
 * prompt, or `'all'` for every huma in the group. A huma that is not mentioned is not woken.
 */
export type Mention = string | { id: string; name?: string };

/** One member of a group chat (`group.members.list()`), since 0.7.0. */
export interface GroupMember {
  /** A huma's id, or the app's service account id for the app itself. */
  id: string;
  /** `app` is your program (the key), `huma` a huma; `person` and `agent` only in a group someone else changed. */
  kind: 'app' | 'huma' | 'person' | 'agent';
  name: string;
  /** `owner` for whoever made the group. */
  role: 'owner' | 'member';
  raw: unknown;
}

export type StopResult = { stopped: true; runId: string | null } | { stopped: false; reason: 'nothing_running' };

export interface MessagePage {
  /** Oldest first. */
  messages: Message[];
  /** Pass as `cursor` for the next (older) page. Null on the last. */
  nextCursor: string | null;
}

export interface PollResult {
  /** Oldest first. */
  messages: Message[];
  /** True when the wait ran out with nothing new. Call again the same way. */
  timedOut: boolean;
}

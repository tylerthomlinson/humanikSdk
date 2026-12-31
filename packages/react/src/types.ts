/**
 * Public types of @humanikio/react (spec docs/specs/v1.md section 6). The wire shapes
 * (`ThreadView`, `MessageView`) are the route handler's (`@humanikio/sdk/server`, spec 5.2):
 * this package has no dependency on @humanikio/sdk, so they are declared again here.
 * TWIN: packages/sdk/src/server/routes/threadRoutes.ts (ThreadView) and
 * packages/sdk/src/server/services/messageView.ts (MessageView). Change both together.
 */

export type ThreadStatus = 'idle' | 'working' | 'queued';

/** A line the platform posted, not words the huma wrote. Branch on `code`; new codes can appear. */
export interface SystemLine {
  kind: 'run_not_started' | 'run_failed';
  /** For example `huma_busy`, `timeout`. */
  code: string;
}

/** One of the user's threads, as `GET /threads` returns it. */
export interface ThreadView {
  id: string;
  title: string;
  createdAt: string;
  lastMessageAt: string | null;
  /** Live from HumaChat with @humanikio/sdk 0.6.0 or later on the server: `working` or `queued` whoever started the work; `idle` if it could not be read. */
  status: ThreadStatus;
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
  /** A signed link: use it as an image's `src` or a link. Anyone who has it can open the file. */
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  kind: 'image' | 'video' | 'audio' | 'file';
}

/** Files sent together: each is its own message, and they share `id`. The text is on the first. */
export interface Album {
  id: string;
  /** The file's place, from 0. */
  index: number;
  size: number;
}

/** One message, as the handler sends it to the browser. */
export interface MessageView {
  id: string;
  /** `user` is the signed-in user, `assistant` the huma, `system` a staff member's line. */
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  /** The ids of the user's messages this one answers. Empty when it answers none. */
  answers: string[];
  /** Set on a platform line (busy, failed, not started). */
  systemLine: SystemLine | null;
  /**
   * Set when the huma asked another huma and this is what came of it. It arrives after the answer
   * that said it asked. Null on every other line, absent from a handler older than sdk 0.9.0.
   */
  passedOn?: PassedOn | null;
  /** The answer was cut short by a stop; `content` is what was written by then. */
  stopped: boolean;
  /** The file on this message (since 0.8.0). Absent from a handler older than sdk 0.10.0. */
  attachment?: Attachment | null;
  /** Set when the file was sent together with others (since 0.8.0). */
  album?: Album | null;
}

/** A message in `useHumaChat().messages`. */
export interface HumaChatMessage extends MessageView {
  /**
   * True from the moment the user's own message is shown until the server has stored it. Its
   * `id` is a temporary `local_…` id until then, swapped for the real one in place.
   */
  pending: boolean;
}

/** What the page says about where the user is. Sent with a message for the handler's `context()`. */
export interface PageContext {
  path: string;
}

/** Headers for every call, or a function that makes them (for example a fresh bearer token). */
export type HumaHeaders = Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);

/** What both hooks need to reach the route handler. */
export interface HumaRouteOptions {
  /** Where the handler is mounted, for example `/api/huma` or `https://api.example.com/huma`. */
  api: string;
  headers?: HumaHeaders;
  /** A custom fetch. Default: the global one. */
  fetch?: typeof fetch;
}

/**
 * `working` (since 0.4.0): the huma is working in this thread with no message of this user waiting
 * for it, for example work a schedule or another caller started. A send now is refused with
 * `run_in_progress` (unless the handler queues), so an app can show the huma as busy.
 */
export type HumaChatStatus = 'loading' | 'idle' | 'sending' | 'waiting' | 'working' | 'stopping';

export interface UseHumaChatOptions extends HumaRouteOptions {
  /** An existing thread. Omit or pass null to start a new one on the first send. */
  threadId?: string | null;
  /** Default page context sent with every message. */
  page?: PageContext;
  /** Seconds each long-poll asks the server to hold. The handler caps it (`maxWait`). Default 25. */
  wait?: number;
  /**
   * Milliseconds to wait for an answer before reporting `answer_timeout`. Default 2 hours, the
   * longest a huma's run can last. The hook keeps checking after that, once a minute, and shows
   * the answer if it still comes; it stops when the huma is no longer working in the thread.
   */
  answerTimeout?: number;
  /**
   * Milliseconds between reads of the huma's text so far (`draft`) while a message waits.
   * Default 3000. 0 turns the draft off.
   */
  draftInterval?: number;
  /**
   * How long, in milliseconds, the hook keeps reading the open thread after a line arrives or the
   * tab is shown, though no message waits. That is how an answer another huma gave shows, minutes
   * after the first answer. Default 15 minutes. No read runs while the tab is hidden. 0 turns it off.
   */
  followFor?: number;
  /**
   * Called once for each line that ends a wait (an answer, a stopped answer or a platform line),
   * and for each answer passed on from another huma (`passedOn`), which ends no wait.
   */
  onAnswer?: (message: HumaChatMessage) => void;
  onError?: (error: HumaRouteError) => void;
}

export interface SendOptions {
  page?: PageContext;
  /** Files to send with the text, which may then be blank. The handler's `files` option must be on. */
  files?: File[];
}

/** Where a send landed. */
export interface StopResult {
  /** True when a running answer was stopped; false when nothing was running. */
  stopped: boolean;
}

export interface SendResult {
  threadId: string;
  messageId: string;
}

export interface UseHumaChatResult {
  /** Oldest first, including the user's own message the moment it is sent. */
  messages: HumaChatMessage[];
  /** Resolves to where the message landed, or null when it was refused (see `error`). Never rejects. */
  send: (text: string, opts?: SendOptions) => Promise<SendResult | null>;
  /**
   * Stops the huma's answer. The cut-short answer arrives with `stopped: true`. Resolves
   * `{ stopped }` (false = nothing was running), or `null` when it failed: see `error`.
   * Never rejects.
   */
  stop: () => Promise<StopResult | null>;
  status: HumaChatStatus;
  /** The last failure, cleared on the next send. */
  error: HumaRouteError | null;
  /** The thread on screen. Set after the first send when started with no thread. */
  threadId: string | null;
  /**
   * What the huma has written so far while a message waits, or null. Show it as a draft answer;
   * it is cleared when the answer arrives, and the answer holds this text and anything after it.
   * Only a huma on managed agents has one.
   */
  draft: HumaDraft | null;
  /** Older messages can be loaded (since 0.8.0, with sdk 0.10.0 on the server). */
  hasOlder: boolean;
  loadingOlder: boolean;
  /** Puts the next 100 older messages at the top. True when some were added; a failure is in `error`. */
  loadOlder: () => Promise<boolean>;
}

/** The huma's text so far (`UseHumaChatResult.draft`). */
export interface HumaDraft {
  /** Every step written so far, with a blank line between steps. */
  text: string;
  /** When the text last changed, ISO 8601. */
  updatedAt: string;
}

export interface UseHumaThreadsOptions extends HumaRouteOptions {
  /** Load the list only when true. Default true. */
  enabled?: boolean;
  /**
   * While any thread in the list is `working` or `queued`, read the list again this often, in ms,
   * quietly (no `loading`), until every thread is idle. Default 10000. 0 turns it off.
   */
  statusInterval?: number;
  /**
   * While every thread is idle, read the list again this often, in ms, so work started elsewhere
   * (a schedule, another caller) shows. Default 60000. 0 turns it off. No check runs while the
   * browser tab is hidden, and one runs at once when the tab is shown again (since 0.4.1).
   */
  idleInterval?: number;
}

export interface UseHumaThreadsResult {
  /** Newest activity first. */
  threads: ThreadView[];
  create: (opts?: { title?: string }) => Promise<ThreadView | null>;
  rename: (threadId: string, title: string) => Promise<ThreadView | null>;
  /** Archives the thread in HumaChat and drops it from the list. */
  archive: (threadId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  status: 'loading' | 'idle';
  error: HumaRouteError | null;
}

/**
 * A failed call to the route handler. `code` is the handler's stable `error` code
 * (`unauthorized`, `run_in_progress`, `rate_limited`, `daily_cap`, …) or one of this package's:
 * `network_error` (no answer reached the browser), `invalid_response` (not the handler's JSON),
 * `answer_timeout` (no answer within `answerTimeout`). Branch on `code`, never on `message`.
 */
export class HumaRouteError extends Error {
  readonly code: string;
  /** The HTTP status; 0 when no answer arrived. */
  readonly status: number;
  /** Seconds to wait before trying again, on `rate_limited` and `daily_cap`. */
  readonly retryAfter: number | null;

  constructor(init: { code: string; message: string; status: number; retryAfter?: number | null }) {
    super(init.message);
    this.name = 'HumaRouteError';
    this.code = init.code;
    this.status = init.status;
    this.retryAfter = init.retryAfter ?? null;
  }
}

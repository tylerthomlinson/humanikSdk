/**
 * Public types of the group hooks (docs/specs/groups.md, since 0.5.0). The wire shapes are the
 * group handler's (`createHumaGroupHandler` in @humanikio/sdk/server), declared again here because
 * this package has no dependency on @humanikio/sdk.
 * TWIN: packages/sdk/src/server/routes/groupRoutes.ts (GroupView, GroupMemberView, HumaOption),
 * routes/groupThreadRoutes.ts (GroupThreadView) and services/groupMessageView.ts. Change both together.
 */

import type { HumaDraft, HumaRouteError, HumaRouteOptions, MessageView, PageContext, ThreadStatus } from './types.js';

/** One of the user's groups (`GET /groups`). */
export interface GroupView {
  id: string;
  name: string;
  createdAt: string;
  lastMessageAt: string | null;
  /**
   * Up to three members for the group's picture (since 0.6.0, with `@humanikio/sdk` 0.8.0): humi
   * first, then people, never your app or the signed-in user. Draw them with `GroupAvatar`. Empty
   * when the server could not read the members, or from an older server.
   */
  faces: GroupMemberView[];
}

/** A huma users may add (`GET /humas`). */
export interface HumaOption {
  id: string;
  name: string;
}

/** A member of a group. Your app is `app`, with no id. */
export interface GroupMemberView {
  id: string | null;
  kind: 'app' | 'huma' | 'person' | 'agent';
  name: string;
}

export interface GroupThreadView {
  id: string;
  title: string;
  createdAt: string | null;
  lastMessageAt: string | null;
  status: ThreadStatus;
  /** The humi working in it now. */
  workingBy: string[];
}

/** A group message as the handler sends it: who wrote it, on top of a MessageView. */
export interface GroupMessageView extends MessageView {
  /**
   * One of your users wrote it, or (since 0.5.1) a person in the group wrote it in HumaChat itself.
   * `isYou`: the user reading.
   */
  author: { name: string; isYou: boolean } | null;
  /** A huma wrote it. */
  huma: { id: string; name: string } | null;
}

/** A message in `useHumaGroup().messages`. */
export interface GroupChatMessage extends GroupMessageView {
  /** The user's own message, shown before the server has it (a temporary `local_…` id). */
  pending: boolean;
}

export interface UseHumaGroupsOptions extends HumaRouteOptions {
  /** Load only when true. Default true. */
  enabled?: boolean;
  /** Read the list again this often, in ms, while the tab is shown. Default 30000. 0 turns it off. */
  refreshInterval?: number;
}

export interface UseHumaGroupsResult {
  /** Newest activity first. */
  groups: GroupView[];
  /** The humi the user may put in a group. */
  humas: HumaOption[];
  create: (params: { name: string; humaIds?: string[] }) => Promise<GroupView | null>;
  refresh: () => Promise<void>;
  status: 'loading' | 'idle';
  error: HumaRouteError | null;
}

export interface UseHumaGroupOptions extends HumaRouteOptions {
  /** The group on screen; null shows nothing. */
  groupId: string | null;
  /** The thread to open first. Omit for the newest; `null` for none (the first send starts one). */
  threadId?: string | null;
  page?: PageContext;
  /** Seconds each long-poll asks the server to hold. Default 25. */
  wait?: number;
  /** While a huma works in the open thread (or just after a send), read its status this often, in ms. Default 3000. */
  statusInterval?: number;
  /** Otherwise, read the threads and members again this often, in ms. Default 30000. 0 turns it off. */
  idleInterval?: number;
  onError?: (error: HumaRouteError) => void;
}

export interface GroupSendOptions {
  /**
   * Who the message wakes: huma ids, or `['all']`. Omit to read them from the text, as HumaChat's
   * console does: `@all`, or `@` and a huma's name. With none, the message goes to every huma in
   * the group (unless the handler is set to `unmentioned: 'nobody'`), as a person's does in HumaChat.
   */
  mentions?: string[];
  page?: PageContext;
  /** Files to send with the text, which may then be blank. The handler's `files` option must be on. */
  files?: File[];
}

export interface UseHumaGroupResult {
  group: { id: string; name: string } | null;
  members: GroupMemberView[];
  /** The humi in the group (members of kind `huma`), for a mention picker. */
  humas: Array<{ id: string; name: string }>;
  /** The group's threads, newest activity first. Shared by everyone in the group. */
  threads: GroupThreadView[];
  /** The thread on screen, or null before the first send of a new one. */
  threadId: string | null;
  /** Opens a thread; null starts a new one on the next send. */
  select: (threadId: string | null) => void;
  /** Oldest first: every line in the thread, whoever wrote it, kept live while the thread is open. */
  messages: GroupChatMessage[];
  send: (text: string, opts?: GroupSendOptions) => Promise<{ threadId: string; messageId: string } | null>;
  /** Stops one huma, or every huma working in the thread. Resolves with who stopped, or null on failure. */
  stop: (humaId?: string) => Promise<string[] | null>;
  /** The humi working in the open thread now. */
  working: string[];
  /** The text so far of a huma working in the open thread, when one is on managed agents. */
  draft: HumaDraft | null;
  /** Older messages can be loaded (since 0.8.0, with sdk 0.10.0 on the server). */
  hasOlder: boolean;
  loadingOlder: boolean;
  /** Puts the next 100 older messages at the top. True when some were added; a failure is in `error`. */
  loadOlder: () => Promise<boolean>;
  addHuma: (humaId: string) => Promise<boolean>;
  removeHuma: (humaId: string) => Promise<boolean>;
  rename: (name: string) => Promise<boolean>;
  /** Deletes the group for everyone in it. Cannot be undone. */
  remove: () => Promise<boolean>;
  renameThread: (threadId: string, title: string) => Promise<boolean>;
  archiveThread: (threadId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  status: 'loading' | 'idle' | 'sending';
  error: HumaRouteError | null;
}

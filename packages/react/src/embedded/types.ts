/**
 * Public types of @humanikio/react/embedded (spec docs/specs/embedded.md).
 */

import type { CSSProperties } from 'react';
import type { HumaChatMessage, HumaHeaders, PageContext } from '../types.js';
import type { FileTrayOptions } from '../useFileTray.js';

/** One huma your app offers. Its `api` route fixes the huma's id on your server (`humaId`). */
export interface EmbeddedHuma {
  /** Your name for it, for example `sales`. Stable: the last huma is remembered by it. */
  id: string;
  name: string;
  /** Where this huma's `createHumaChatHandler` is mounted, for example `/api/huma/sales`. */
  api: string;
  /** One line under the name in the list. */
  description?: string;
  /** The heading it sits under in the list. Humas with the same one are shown together. */
  group?: string;
  /** Draws the face. Default: `id`. Pass the HumanikOS huma id for the same face as the console. */
  faceSeed?: string;
  /** A sentence on an empty chat. */
  intro?: string;
  /** Questions on an empty chat; a click sends one. */
  starters?: string[];
}

export interface EmbeddedLook {
  /** Default `dark`. Every colour is also a CSS variable (`--hk-bg`, `--hk-fg` and others). */
  theme?: 'dark' | 'light';
  className?: string;
  /** A place for the `--hk-…` variables. */
  style?: CSSProperties;
}

interface EmbeddedRoute {
  /** Headers for every call, or a function that makes them (for example a fresh bearer token). */
  headers?: HumaHeaders;
  fetch?: typeof fetch;
  /** Sent with each message for the handler's `context()`. Default: the page's own path. */
  page?: PageContext;
  /**
   * Let people attach files. Default false, as on the route handler: turn on both. Pass the same
   * limits as the handler's `files`.
   */
  files?: boolean | FileTrayOptions;
}

export interface HumaChatPanelProps extends EmbeddedRoute, EmbeddedLook {
  huma: EmbeddedHuma;
  /** The chat to open. Default: the latest one. */
  initialThreadId?: string | null;
  onThreadChange?: (threadId: string | null) => void;
  /** An answer, a stopped answer or a platform line arrived. */
  onAnswer?: (message: HumaChatMessage) => void;
}

export interface HumaDockProps extends EmbeddedRoute, EmbeddedLook {
  /** The humas people can talk to, in the order shown. With one, there is no list. */
  humas: EmbeddedHuma[];
  /**
   * Show nothing, for example on a page with its own chat. Chats in progress go on. Use this, not
   * an unmount, so an answer that arrives meanwhile is still marked on the button.
   */
  hidden?: boolean;
  /** Keeps what this browser tab remembers apart from another dock's. Default `default`. */
  storageKey?: string;
}

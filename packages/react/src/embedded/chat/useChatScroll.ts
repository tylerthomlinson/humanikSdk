/**
 * Scrolling in a huma chat. A new line, or the huma working, scrolls to the bottom. Older messages
 * load when the reader comes near the top, and the line they were reading stays where it was.
 *
 * Put `ref` and `props` on the element that scrolls. After a load fails, only the "Load older"
 * button tries again.
 */

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

const NEAR_TOP = 300;
const NEAR_BOTTOM = 80;

export function useChatScroll({ threadId, firstId, lastId, activity, hasOlder, loadingOlder, loadOlder }: {
  threadId: string | null;
  firstId: string | undefined;
  lastId: string | undefined;
  /** Changes whenever what is under the last message grows: who works, the draft's length. */
  activity: string;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => Promise<boolean>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fromBottom = useRef(0);
  const atBottom = useRef(true);
  const autoOff = useRef(false);
  const before = useRef<{ threadId: string | null; firstId?: string; lastId?: string }>({ threadId: null });

  const note = (el: HTMLDivElement) => {
    fromBottom.current = el.scrollHeight - el.scrollTop;
    atBottom.current = fromBottom.current - el.clientHeight < NEAR_BOTTOM;
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const was = before.current;
    before.current = { threadId, firstId, lastId };
    if (was.threadId !== threadId) autoOff.current = false;
    const olderAdded = was.threadId === threadId && was.lastId === lastId && was.firstId !== undefined && was.firstId !== firstId;
    el.scrollTop = olderAdded ? el.scrollHeight - fromBottom.current : el.scrollHeight;
    note(el);
  }, [threadId, firstId, lastId, activity]);

  // The message box grew (files waiting, a longer text) or the window changed: stay at the bottom.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const load = useCallback(async () => {
    autoOff.current = !(await loadOlder());
  }, [loadOlder]);

  return {
    ref,
    load,
    props: {
      // The browser's own anchoring would move the page a second time.
      style: { overflowAnchor: 'none' as const },
      onScroll: () => {
        const el = ref.current;
        if (!el) return;
        note(el);
        if (el.scrollTop < NEAR_TOP && hasOlder && !loadingOlder && !autoOff.current) void load();
      },
      // A picture that arrives makes its message taller: stay at the bottom if the reader is there.
      onLoadCapture: () => {
        const el = ref.current;
        if (el && atBottom.current) el.scrollTop = el.scrollHeight;
      },
    },
  };
}

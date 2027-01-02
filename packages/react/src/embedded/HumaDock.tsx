/**
 * `HumaDock` (spec docs/specs/embedded.md): a round button in the bottom right corner that opens a
 * side panel where people talk to the humas your app defines. Put it once in the layout of the
 * signed-in pages, beside the page and not inside anything with a CSS `transform`.
 *
 *   <HumaDock humas={[{ id: 'sales', name: 'Sales', api: '/api/huma/sales' }]} headers={authHeaders} />
 *
 * After the HumanikOS console's dongle and side panel (hos-frontend WorkspaceNovaFab,
 * StandaloneAgentPanel), without Nova: an app offers its own list.
 *
 * - No request is made until the panel first opens, or unless a chat was still working when the
 *   page was reloaded.
 * - A conversation stays mounted while the panel is closed, and while its huma works after another
 *   one was picked. That is how the button and the list know "working" and "replied".
 * - The panel is moved off the screen, not removed, so the scroll position and an unsent message
 *   are there when it opens again.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Conversation } from './chat/Conversation.js';
import { DockButton } from './dock/DockButton.js';
import { readDockMemory, writeDockMemory } from './dock/dockMemory.js';
import { HumaPicker, type HumaMark } from './dock/HumaPicker.js';
import { EmbeddedRoot } from './styles/EmbeddedRoot.js';
import { Icon } from './styles/icons.js';
import type { HumaDockProps } from './types.js';

const NO_MARK: HumaMark = { working: false, replied: false };

export function HumaDock({ humas, hidden = false, storageKey = 'default', theme, className, style, ...route }: HumaDockProps) {
  const [open, setOpen] = useState(false);
  /** Opened once, or a chat to pick up again: from then on conversations are mounted. */
  const [started, setStarted] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, HumaMark>>({});
  const [loaded, setLoaded] = useState(false);
  const threads = useRef<Record<string, string>>({});
  const panel = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Humas that were working before a reload and have not reported since. */
  const restored = useRef(new Set<string>());
  const wasShown = useRef(false);

  const only = humas.length === 1 ? humas[0]! : null;
  const picked = only ?? humas.find((h) => h.id === pickedId) ?? null;
  const shown = open && !hidden;

  // After mount, not during render: the server has no sessionStorage, and the two must match.
  useEffect(() => {
    const last = readDockMemory(storageKey);
    threads.current = { ...last.threads };
    restored.current = new Set(last.working);
    setPickedId(last.humaId);
    if (last.working.length > 0) {
      setMarks(Object.fromEntries(last.working.map((id) => [id, { working: true, replied: false }])));
      setStarted(true);
    }
    setLoaded(true);
  }, [storageKey]);

  const remember = useCallback(() => {
    if (!loaded) return;
    writeDockMemory(storageKey, {
      humaId: pickedId,
      threads: threads.current,
      working: Object.keys(marks).filter((id) => marks[id]!.working),
    });
  }, [loaded, storageKey, pickedId, marks]);
  useEffect(remember, [remember]);

  const mark = useCallback((id: string, change: Partial<HumaMark>) => {
    setMarks((all) => {
      const was = all[id] ?? NO_MARK;
      const next = { ...was, ...change };
      return next.working === was.working && next.replied === was.replied ? all : { ...all, [id]: next };
    });
  }, []);

  /** The huma whose chat is on screen now; an answer from any other is marked "replied". */
  const onScreen = useRef<string | null>(null);
  onScreen.current = shown ? picked?.id ?? null : null;
  useEffect(() => {
    if (shown && picked) mark(picked.id, { replied: false });
  }, [shown, picked, mark]);

  const repliedHuma = humas.find((h) => marks[h.id]?.replied) ?? null;
  const workingHuma = humas.find((h) => marks[h.id]?.working) ?? null;
  // What a click opens: an answer waiting to be read comes before the last chat.
  const next = repliedHuma ?? picked;

  const openPanel = () => {
    if (next) setPickedId(next.id);
    setStarted(true);
    setOpen(true);
  };
  const closePanel = useCallback(() => setOpen(false), []);

  // Closed: the keyboard focus goes back to the button it came from.
  useEffect(() => {
    if (wasShown.current && !open) root.current?.querySelector<HTMLElement>('.hk-dock-button')?.focus({ preventScroll: true });
    wasShown.current = shown;
  }, [shown, open]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      // A menu in the panel, or a dialog of the page, that used this Escape says so.
      if (e.key === 'Escape' && !e.defaultPrevented) closePanel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, closePanel]);

  // Ready to type on open. Not on touch screens, where the keyboard would cover the chat.
  const pickedKey = picked?.id;
  useEffect(() => {
    if (!shown) return;
    const box = panel.current?.querySelector<HTMLElement>('[data-hk-active] textarea:not(:disabled)');
    if (box && window.matchMedia?.('(hover: hover)').matches) box.focus({ preventScroll: true });
    else panel.current?.focus({ preventScroll: true });
  }, [shown, pickedKey]);

  if (humas.length === 0) return null;

  const close = (
    <button type="button" className="hk-icon-button" onClick={closePanel} aria-label="Close" title="Close">
      <Icon name="close" />
    </button>
  );
  const back = only ? undefined : (
    <button type="button" className="hk-icon-button" onClick={() => setPickedId(null)} aria-label="Choose another huma" title="Choose another huma">
      <Icon name="back" />
    </button>
  );
  const mounted = started ? humas.filter((h) => h.id === picked?.id || marks[h.id]?.working) : [];

  return (
    <EmbeddedRoot theme={theme} className={className} style={style}>
      <div ref={root} hidden={hidden}>
        {!open && (
          <DockButton
            humas={humas}
            huma={next}
            working={workingHuma !== null}
            replied={repliedHuma !== null}
            onClick={openPanel}
          />
        )}
        <aside ref={panel} className="hk-dock-panel" data-open={open || undefined} aria-label="Chat with a huma" aria-hidden={!open} tabIndex={-1}>
          {started && !picked && (
            <div className="hk-chat">
              <header className="hk-header">
                <h2 className="hk-title">Choose a huma</h2>
                <span className="hk-grow" />
                {close}
              </header>
              <HumaPicker humas={humas} marks={marks} onPick={setPickedId} />
            </div>
          )}
          {mounted.map((h) => (
            <div key={h.id} className="hk-session" hidden={h.id !== picked?.id} data-hk-active={h.id === picked?.id || undefined}>
              <Conversation
                {...route}
                huma={h}
                initialThreadId={threads.current[h.id] ?? null}
                leading={back}
                trailing={close}
                onThreadChange={(id) => {
                  if (id) threads.current[h.id] = id;
                  else delete threads.current[h.id];
                  remember();
                }}
                onWorking={(working) => {
                  // It finished while the page was reloading, so no `onAnswer` came for it.
                  const missed = restored.current.delete(h.id) && !working && onScreen.current !== h.id;
                  mark(h.id, missed ? { working, replied: true } : { working });
                }}
                onAnswer={() => {
                  if (onScreen.current !== h.id) mark(h.id, { replied: true });
                }}
              />
            </div>
          ))}
        </aside>
      </div>
    </EmbeddedRoot>
  );
}

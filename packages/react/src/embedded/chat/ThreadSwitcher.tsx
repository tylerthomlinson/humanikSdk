/**
 * The person's chats with this huma: the open chat's title, which opens the list (newest first),
 * and "New chat". A chat the huma is busy in says so, whoever started the work.
 */

import { useEffect, useRef, useState } from 'react';
import type { ThreadView } from '../../types.js';
import { Icon } from '../styles/icons.js';
import { timeAgo } from '../words/formatWords.js';

export function ThreadSwitcher({ threads, threadId, onSelect, onNew, disabled }: {
  threads: ThreadView[];
  threadId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Before the dock sees it (capture), or one Escape would close the panel too.
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={root} className="hk-threads">
      <button type="button" className="hk-threads-open" disabled={disabled} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{threadId === null ? 'New chat' : threads.find((t) => t.id === threadId)?.title || 'Chat'}</span>
        <Icon name="down" size={14} />
      </button>
      <button type="button" className="hk-icon-button" disabled={disabled || threadId === null} onClick={() => { onNew(); setOpen(false); }} aria-label="New chat" title="New chat">
        <Icon name="plus" />
      </button>
      {open && (
        <div className="hk-threads-list">
          {threads.length === 0 && <p className="hk-note">No chats yet.</p>}
          {threads.map((t) => (
            <button key={t.id} type="button" aria-current={t.id === threadId || undefined} onClick={() => { onSelect(t.id); setOpen(false); }}>
              <span className="hk-thread-title">{t.title || 'Chat'}</span>
              <span className="hk-dim">
                {timeAgo(t.lastMessageAt ?? t.createdAt)}
                {t.status !== 'idle' && <span className="hk-live">{t.status === 'queued' ? 'Queued' : 'Working'}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

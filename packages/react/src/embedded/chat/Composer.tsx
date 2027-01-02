/**
 * The message box: a text area that grows, Enter to send, Shift+Enter for a new line. While the
 * huma answers, the button stops it. With a `tray`, files come by the paperclip, a paste or a drop
 * on the conversation. A send empties the box at once; if it is refused, the text and files return.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import type { FileTray, LeftOutFile } from '../../useFileTray.js';
import { Icon } from '../styles/icons.js';
import { fileSize } from '../words/formatWords.js';

const WHY: Record<LeftOutFile['reason'], string> = {
  too_big: 'is too large',
  too_many: 'is over the number of files for one message',
  over_total: 'would make the files too large together',
  empty: 'is empty',
};
const MAX_HEIGHT = 180;

export function Composer({ onSend, onStop, tray, busy, stopping, sending, disabled, placeholder }: {
  /** False when the message was refused. */
  onSend: (text: string, files: File[]) => Promise<boolean>;
  onStop: () => void;
  /** Null: files are off. */
  tray: FileTray | null;
  busy: boolean;
  stopping: boolean;
  sending: boolean;
  disabled: boolean;
  placeholder: string;
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const files = tray?.files ?? [];
  const canSend = !disabled && !sending && !busy && (text.trim().length > 0 || files.length > 0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const send = () => {
    if (!canSend) return;
    void onSend(text.trim(), files).then((sent) => {
      if (sent) return;
      // Anything typed or added since then is kept.
      setText((now) => now || text);
      if (files.length > 0) tray?.add(files);
    });
    setText('');
    tray?.clear();
  };

  return (
    <div>
      {tray && files.length > 0 && (
        <ul className="hk-tray" aria-label="Files to send">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${i}`}>
              <Icon name="file" size={14} />
              <span className="hk-tray-name">{f.name}</span>
              <span className="hk-dim">{fileSize(f.size)}</span>
              <button type="button" onClick={() => tray.remove(i)} aria-label={`Remove ${f.name}`}><Icon name="close" size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      {tray?.leftOut.map((f, i) => (
        <p key={`${f.name}-${i}`} className="hk-left-out" role="alert">Not added: {f.name} {WHY[f.reason]}.</p>
      ))}
      <div className="hk-composer" data-disabled={disabled || undefined}>
        {tray && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                tray.add(e.target.files ?? []);
                e.target.value = '';
                box.current?.focus();
              }}
            />
            <button type="button" className="hk-round" onClick={() => picker.current?.click()} disabled={disabled} aria-label="Attach files" title="Attach files">
              <Icon name="clip" size={18} />
            </button>
          </>
        )}
        <textarea
          ref={box}
          rows={1}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Message"
          onChange={(e) => setText(e.target.value)}
          onPaste={tray?.onPaste}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
        />
        {busy ? (
          <button type="button" className="hk-round hk-stop" onClick={onStop} disabled={stopping} aria-label="Stop the answer" title="Stop"><span /></button>
        ) : (
          <button type="button" className="hk-round hk-send" onClick={send} disabled={!canSend} aria-label="Send" title="Send"><Icon name="send" size={18} /></button>
        )}
      </div>
    </div>
  );
}

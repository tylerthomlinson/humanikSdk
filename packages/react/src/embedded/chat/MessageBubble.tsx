/**
 * One message: the person's on the right as typed, the huma's on the left with its markdown drawn,
 * a platform line (busy, failed, not started) small and centred, in words. Files are above the
 * text. Under an answer, on hover (always on touch screens): the time and Copy.
 */

import type { Attachment, HumaChatMessage } from '../../types.js';
import { Markdown } from '../markdown/Markdown.js';
import { Icon } from '../styles/icons.js';
import { fileSize } from '../words/formatWords.js';
import { systemLineWords } from '../words/systemLineWords.js';
import { CopyButton } from './CopyButton.js';

export function MessageBubble({ message, files }: { message: HumaChatMessage; files: Attachment[] }) {
  if (message.role === 'system' || message.systemLine) {
    return <p className="hk-note">{message.systemLine ? systemLineWords(message.systemLine) : message.content}</p>;
  }
  const time = new Date(message.createdAt);
  const hasText = message.content.trim().length > 0;
  const bare = !hasText && files.length > 0;

  if (message.role === 'user') {
    return (
      <div className="hk-mine" data-pending={message.pending || undefined}>
        <MessageFiles files={files} />
        {!bare && <div className="hk-bubble" title={time.toLocaleString()}>{message.content}</div>}
      </div>
    );
  }
  return (
    <div className="hk-theirs">
      <MessageFiles files={files} />
      {(!bare || message.stopped) && (
        <div className="hk-bubble">
          {hasText ? <Markdown text={message.content} /> : <span className="hk-dim">(no text)</span>}
          {message.stopped && <p className="hk-dim hk-stopped">Stopped before it finished</p>}
        </div>
      )}
      <div className="hk-meta">
        <time dateTime={message.createdAt} title={time.toLocaleString()}>{time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
        {hasText && <CopyButton text={message.content} label="Copy the answer" />}
      </div>
    </div>
  );
}

/** The huma's text so far, while it works. */
export function DraftBubble({ text }: { text: string }) {
  return <div className="hk-theirs"><div className="hk-bubble hk-draft"><Markdown text={text} /></div></div>;
}

/** Pictures, players, and a row for anything else. The link is signed: whoever has it can open it. */
function MessageFiles({ files }: { files: Attachment[] }) {
  if (files.length === 0) return null;
  const images = files.filter((f) => f.kind === 'image');
  return (
    <div className="hk-files">
      {images.length > 0 && (
        <div className="hk-images" data-many={images.length > 1 || undefined}>
          {images.map((f, i) => (
            <a key={`${f.url}-${i}`} href={f.url} target="_blank" rel="noreferrer" title={f.fileName}><img src={f.url} alt={f.fileName} /></a>
          ))}
        </div>
      )}
      {files.filter((f) => f.kind !== 'image').map((f, i) => {
        const key = `${f.url}-${i}`;
        if (f.kind === 'video') return <video key={key} src={f.url} controls preload="metadata" />;
        if (f.kind === 'audio') return <audio key={key} src={f.url} controls preload="metadata" />;
        return (
          <a key={key} className="hk-file" href={f.url} target="_blank" rel="noreferrer">
            <Icon name="file" size={20} />
            <span>
              <span className="hk-file-name">{f.fileName}</span>
              {f.sizeBytes !== null && <span className="hk-dim">{fileSize(f.sizeBytes)}</span>}
            </span>
          </a>
        );
      })}
    </div>
  );
}

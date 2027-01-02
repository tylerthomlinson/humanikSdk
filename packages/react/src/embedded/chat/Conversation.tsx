/**
 * One huma's conversation: a header (face, name, the chat switcher), the messages, the message box.
 * After Trades Sales' HumaConversation and the console's ConversationView (compact).
 *
 * While the huma works: its text so far, then its face at work with the time since the message. The
 * answer takes the draft's place. Not connected: a screen that says so, with the message box off.
 */

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { HumaAvatar, type HumaState } from '../../faces/HumaAvatar.js';
import { useFileTray } from '../../useFileTray.js';
import { Icon } from '../styles/icons.js';
import type { HumaChatPanelProps } from '../types.js';
import { chatErrorIsFailure, chatErrorWords } from '../words/chatErrorWords.js';
import { dayWord } from '../words/formatWords.js';
import { Composer } from './Composer.js';
import { DraftBubble, MessageBubble } from './MessageBubble.js';
import { messageLines } from './messageLines.js';
import { ThreadSwitcher } from './ThreadSwitcher.js';
import { useChatScroll } from './useChatScroll.js';
import { useEmbeddedChat, type ChatConnection } from './useEmbeddedChat.js';

export type ConversationProps = Omit<HumaChatPanelProps, 'theme' | 'className' | 'style'> & {
  /** Before the face, for example a back button. */
  leading?: ReactNode;
  /** At the end of the header, for example a close button. */
  trailing?: ReactNode;
  onWorking?: (working: boolean) => void;
};

const HEADLINE: Record<Exclude<ChatConnection, 'connected'>, (name: string) => string> = {
  checking: (name) => `Connecting to ${name}`,
  not_connected: (name) => `${name} is not connected yet`,
  unreachable: (name) => `${name} could not be reached`,
};

export function Conversation(props: ConversationProps) {
  const { huma, files = false, leading, trailing } = props;
  const c = useEmbeddedChat(props);
  const { chat, list, connection } = c;
  const connected = connection === 'connected';

  // `working`: busy on something this person did not send here, so there is no time to count from.
  const otherWork = chat.status === 'working';
  const answering = chat.status === 'waiting' || chat.status === 'stopping';
  const busy = answering || otherWork;

  const scroll = useChatScroll({
    threadId: c.threadId,
    firstId: chat.messages[0]?.id,
    lastId: chat.messages[chat.messages.length - 1]?.id,
    activity: `${busy}:${chat.draft?.text.length ?? 0}`,
    hasOlder: chat.hasOlder,
    loadingOlder: chat.loadingOlder,
    loadOlder: chat.loadOlder,
  });
  const tray = useFileTray({ ...(typeof files === 'object' ? files : {}), disabled: !connected || !files });
  const lines = messageLines(chat.messages);
  const lastMine = [...chat.messages].reverse().find((m) => m.role === 'user');
  const seed = huma.faceSeed ?? huma.id;
  const face: HumaState = connection === 'unreachable' ? 'error' : !connected ? 'asleep' : c.working ? 'working' : 'idle';
  const error = connected ? chat.error : connection === 'unreachable' ? list.error : null;

  return (
    <section className="hk-chat" aria-label={huma.name} {...(files ? tray.dropProps : {})}>
      {files && tray.isDragging && (
        <div className="hk-drop"><div><Icon name="clip" size={24} /><p>Drop to attach</p></div></div>
      )}

      <header className="hk-header">
        {leading}
        <HumaAvatar seed={seed} size={30} state={face} label={huma.name} />
        <h2 className="hk-title">{huma.name}</h2>
        <span className="hk-grow" />
        {connected && (
          <ThreadSwitcher threads={list.threads} threadId={c.threadId} onSelect={c.select} onNew={c.startNew} disabled={chat.status === 'sending'} />
        )}
        {trailing}
      </header>

      <div ref={scroll.ref} {...scroll.props} className="hk-scroll">
        <div className="hk-messages">
          {connected && chat.status === 'loading' && lines.length === 0 ? (
            <p className="hk-note hk-middle">Loading the chat</p>
          ) : connected && (lines.length > 0 || busy) ? (
            <>
              {chat.hasOlder && (
                <button type="button" className="hk-older" onClick={() => void scroll.load()} disabled={chat.loadingOlder}>
                  {chat.loadingOlder ? 'Loading' : 'Load older'}
                </button>
              )}
              {lines.map(({ message, files: attached }, i) => {
                const prev = lines[i - 1]?.message;
                const newDay = !prev || dayKey(prev.createdAt) !== dayKey(message.createdAt);
                return (
                  <Fragment key={message.id}>
                    {newDay && <div className="hk-day" role="separator">{dayWord(message.createdAt)}</div>}
                    <MessageBubble message={message} files={attached} />
                  </Fragment>
                );
              })}
              {busy && chat.draft && <DraftBubble text={chat.draft.text} />}
              {busy && (
                <WorkingLine
                  seed={seed}
                  name={huma.name}
                  since={otherWork ? null : lastMine?.createdAt ?? null}
                  label={chat.status === 'stopping' ? 'Stopping' : otherWork ? 'Working on something else in this chat' : 'Working'}
                />
              )}
            </>
          ) : (
            <div className="hk-empty hk-middle">
              <HumaAvatar seed={seed} size={76} state={face} label={huma.name} />
              <h3>{connection === 'connected' ? `Talk to ${huma.name}` : HEADLINE[connection](huma.name)}</h3>
              {connected && (huma.intro ?? huma.description) && <p>{huma.intro ?? huma.description}</p>}
              {connected && huma.starters && huma.starters.length > 0 && (
                <div className="hk-starters">
                  {huma.starters.map((s) => (
                    <button key={s} type="button" disabled={chat.status === 'sending'} onClick={() => void c.send(s)}>{s}</button>
                  ))}
                </div>
              )}
              {connection === 'unreachable' && (
                <div className="hk-starters"><button type="button" onClick={() => void list.refresh()}>Try again</button></div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="hk-foot">
        {error && (
          <p className="hk-error" role="alert" data-failure={chatErrorIsFailure(error) || undefined}>{chatErrorWords(error)}</p>
        )}
        <Composer
          onSend={c.send}
          onStop={() => void chat.stop()}
          tray={files ? tray : null}
          busy={busy}
          stopping={chat.status === 'stopping'}
          sending={chat.status === 'sending'}
          disabled={!connected || chat.status === 'loading'}
          placeholder={connection === 'not_connected' ? 'Not connected yet' : `Message ${huma.name}`}
        />
      </div>
    </section>
  );
}

const dayKey = (iso: string) => new Date(iso).toDateString();

/** "Working · 1m 12s", with the huma's face at work. */
function WorkingLine({ seed, name, since, label }: { seed: string; name: string; since: string | null; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = since ? Math.max(0, Math.floor((now - Date.parse(since)) / 1000)) : 0;
  return (
    <div className="hk-working">
      <HumaAvatar seed={seed} size={26} state="working" label={name} />
      {/* Only the word is read aloud; the seconds would be read every second. */}
      <span aria-live="polite">{label}</span>
      {since && <span className="hk-elapsed" aria-hidden>· {secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`}</span>}
    </div>
  );
}

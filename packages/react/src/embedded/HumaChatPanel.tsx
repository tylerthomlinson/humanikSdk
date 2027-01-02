/**
 * `HumaChatPanel` (spec docs/specs/embedded.md): one huma's whole chat in a box of your page. It
 * fills its parent, so give the parent a height. For the corner button and side panel, `HumaDock`.
 *
 *   <HumaChatPanel huma={{ id: 'help', name: 'Help', api: '/api/huma' }} headers={authHeaders} />
 */

import { Conversation } from './chat/Conversation.js';
import { EmbeddedRoot } from './styles/EmbeddedRoot.js';
import type { HumaChatPanelProps } from './types.js';

export function HumaChatPanel({ theme, className, style, ...chat }: HumaChatPanelProps) {
  return (
    <EmbeddedRoot theme={theme} className={`hk-fill${className ? ` ${className}` : ''}`} style={style}>
      <Conversation key={chat.huma.id} {...chat} />
    </EmbeddedRoot>
  );
}

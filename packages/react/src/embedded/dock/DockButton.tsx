/**
 * The round button in the corner, while the panel is closed. After the console's dongle
 * (hos-frontend components/dongle/CommandDongleButton.tsx):
 *
 *   face      the last huma talked to, or up to three of the humas before the first chat
 *   working   a turning ring
 *   replied   a blue dot, until the chat is opened
 *   hover     who and what, to the left of the button
 */

import { GroupAvatar } from '../../faces/GroupAvatar.js';
import { HumaAvatar } from '../../faces/HumaAvatar.js';
import type { EmbeddedHuma } from '../types.js';

export interface DockButtonProps {
  humas: EmbeddedHuma[];
  /** The huma a click opens, or null for the list. */
  huma: EmbeddedHuma | null;
  working: boolean;
  replied: boolean;
  onClick: () => void;
}

export function DockButton({ humas, huma, working, replied, onClick }: DockButtonProps) {
  const who = huma?.name ?? 'Chat with a huma';
  const what = replied ? 'Replied' : working ? 'Working on it' : huma ? 'Open the chat' : 'Choose one to talk to';
  return (
    <button type="button" className="hk-dock-button" onClick={onClick} aria-label={`${who}: ${what}`}>
      <span className="hk-peek" aria-hidden>
        <span className="hk-peek-who">{who}</span>
        <span className="hk-peek-what">{what}</span>
      </span>
      {huma ? (
        <HumaAvatar seed={huma.faceSeed ?? huma.id} size={34} halo={false} label={huma.name} />
      ) : (
        <GroupAvatar
          size={34}
          ringColor="var(--_surface)"
          label="Chat with a huma"
          faces={humas.slice(0, 3).map((h) => ({ id: h.faceSeed ?? h.id, kind: 'huma' as const, name: h.name }))}
        />
      )}
      {working && <span className="hk-ring" aria-hidden />}
      {replied && <span className="hk-dot" aria-hidden />}
    </button>
  );
}

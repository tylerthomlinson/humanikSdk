/**
 * GroupAvatar (since 0.6.0): a group chat drawn as the faces of up to three of its members, the way
 * the Humanik console's command page draws a group (hos-frontend groupChats/components/ChatAvatar.tsx,
 * `Cluster`): humi first, then people; three faces sit top centre, bottom left and bottom right,
 * two sit corner to corner. Each face has a ring in the page's background colour, so overlapping
 * faces stay apart.
 *
 * Feed it `faces` from useHumaGroups (each group carries up to three) or `members` from useHumaGroup.
 * Your app itself is never drawn (it is `app`, with no id), and neither is the signed-in user when
 * you pass `selfId`.
 */

import { memo } from 'react';
import type { GroupMemberView } from '../groupTypes.js';
import { HumaAvatar, InitialsAvatar, type HumaState } from './HumaAvatar.js';
import { PersonAvatar } from './PersonAvatar.js';

export interface GroupAvatarProps {
  /** The group's members or faces. Order does not matter: humi are drawn first. */
  faces: GroupMemberView[];
  /** Width and height in pixels. Default 40. */
  size?: number;
  /** A member id to leave out, usually the signed-in user. */
  selfId?: string | null;
  /** The state of a huma's face, by huma id (for example `working` while it answers). Default `idle`. */
  stateOf?: (humaId: string) => HumaState | undefined;
  /** The ring behind each face. Default: the page's background (`--huma-ring`, then `--color-background`, then `Canvas`). */
  ringColor?: string;
  /** Read by screen readers. Default: the members' names. */
  label?: string;
  className?: string;
}

const RING = 'var(--huma-ring, var(--color-background, Canvas))';

export const GroupAvatar = memo(function GroupAvatar({
  faces,
  size = 40,
  selfId,
  stateOf,
  ringColor = RING,
  label,
  className,
}: GroupAvatarProps) {
  const shown = faces
    .filter((m): m is GroupMemberView & { id: string } => m.kind !== 'app' && m.id !== null && m.id !== selfId)
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'huma' ? -1 : 1))
    .slice(0, 3);
  const name = label ?? (shown.map((m) => m.name).join(', ') || 'Group');

  if (shown.length === 0) {
    return <InitialsAvatar name={label ?? 'Group'} size={size} className={className} />;
  }

  const small = Math.round(size * 0.6);
  const slots = shown.length === 1
    ? [{ left: (size - small) / 2, top: (size - small) / 2 }]
    : shown.length === 2
      ? [{ left: 0, top: 0 }, { left: size - small, top: size - small }]
      : [
          { left: (size - small) / 2, top: 0 },
          { left: 0, top: size - small },
          { left: size - small, top: size - small },
        ];

  return (
    <span
      role="img"
      aria-label={name}
      className={className}
      style={{ position: 'relative', display: 'block', flexShrink: 0, width: size, height: size }}
    >
      {shown.map((m, i) => (
        <span
          key={m.id}
          aria-hidden
          style={{
            position: 'absolute', left: slots[i]!.left, top: slots[i]!.top, zIndex: 3 - i,
            borderRadius: '9999px', background: ringColor, lineHeight: 0,
          }}
        >
          {m.kind === 'huma'
            ? <HumaAvatar seed={m.id} size={small} label={m.name} state={stateOf?.(m.id) ?? 'idle'} />
            : m.kind === 'person'
              ? <PersonAvatar seed={m.id} name={m.name} size={small} />
              : <InitialsAvatar name={m.name} size={small} />}
        </span>
      ))}
    </span>
  );
});

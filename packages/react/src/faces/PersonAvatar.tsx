/**
 * COPIED from hos-frontend src/components/huma/PersonAvatar.tsx (2026-12-23), so a face in your app is the same
 * face as in the Humanik console. Change the original first, then copy it again. Local difference:
 * Tailwind classes became inline styles, the console colour variables have fallbacks, and the
 * animation CSS ships in faceStyles.ts. Array reads carry `!` for this package's
 * noUncheckedIndexedAccess (each index is in range by construction).
 */

/**
 * PersonAvatar — a person, drawn as a soft bean with a face window.
 *
 * ══ THE RULE THIS ENCODES ══
 *
 * People and AI employees are one family of soft characters, told apart by anatomy:
 *
 *   employee  an abstract shape, eyes straight on the body, inside a halo (HumaAvatar)
 *   person    a bean with a cream face window, pill or dot eyes, and stubby arms — no halo
 *
 * ══ TEMPORARY ON PURPOSE ══
 *
 * This is the simple first version: a few generic variations (colour, window shape, eyes,
 * arms), all derived from the person's id, nothing stored. The planned replacement is a
 * Figma-drawn parts kit rendered through DiceBear, with hats, outfits and a profile editor —
 * see memory `humachat-threads-overhaul`. Keep this component's props stable
 * (`seed`, `name`, `size`, `photoUrl`) so that swap does not touch any caller.
 *
 * Colours are candy colours, never skin tones: a hash must not guess at what a real person
 * looks like.
 */

import { memo, useId } from 'react'
import { humaHash, idleTiming, Snooze } from './HumaAvatar.js'
import { useFaceStyles } from './faceStyles.js'

const BODY = ['#FF6FB1', '#FFB547', '#7ED957', '#4FC3F7', '#B388FF', '#FF7A6B', '#FFD84D', '#5EE6C4', '#8C9EFF'] as const
const INK = '#1B1A20'
const CREAM = '#FFF6EC'

/** The bean, widening a little towards the bottom. Runs past the frame; the circle clips it. */
const BEAN = 'M24 6.5C33.5 6.5 38.5 13 38.5 22.5C38.5 30 40 38 40.5 49H7.5C8 38 9.5 30 9.5 22.5C9.5 13 14.5 6.5 24 6.5Z'
const BELLY_SHADE = 'M8 40C16 44 32 44 40 40L40.5 49H7.5Z'

const WINDOWS = [
  // oval
  'M24 12C29 12 32.5 15.5 32.5 20S29 28 24 28 15.5 24.5 15.5 20 19 12 24 12Z',
  // round
  'M24 12.2A7.8 7.8 0 1 1 23.99 12.2Z',
  // wide
  'M16.5 16.5C16.5 13.5 19 12.5 24 12.5S31.5 13.5 31.5 16.5V23C31.5 26.5 29 27.5 24 27.5S16.5 26.5 16.5 23Z',
] as const

const ARMS = {
  down: [
    'M10.5 28.5C6.5 29 4 33.5 5 37.5C5.8 40.2 8.8 40 10 37.6Z',
    'M37.5 28.5C41.5 29 44 33.5 43 37.5C42.2 40.2 39.2 40 38 37.6Z',
  ],
  wave: [
    'M10.5 28.5C6.5 29 4 33.5 5 37.5C5.8 40.2 8.8 40 10 37.6Z',
    'M37 27C41.5 25 43.5 19.5 41.8 16C40.6 13.6 37.5 14.3 37 17Z',
  ],
} as const

export interface PersonTraits {
  colour: string
  window: string
  pillEyes: boolean
  wave: boolean
}

export function personTraits(seed: string): PersonTraits {
  const h = humaHash(`person|${seed || 'person'}`)
  return {
    colour: BODY[h % BODY.length]!,
    window: WINDOWS[(h >>> 4) % WINDOWS.length]!,
    pillEyes: ((h >>> 7) & 1) === 0,
    wave: (h >>> 9) % 3 === 0,
  }
}

export interface PersonAvatarProps {
  /** Stable id (uid). Falls back to the name, which changes when the person renames. */
  seed?: string
  /** Display name — the accessible label. */
  name: string
  size?: number
  /** An uploaded photo wins over the drawing. */
  photoUrl?: string
  /**
   * Not online: eyes closed and snoring, body dimmed, z's above — the same as an employee whose
   * machine is off, so presence reads the same way for everyone in a list.
   */
  asleep?: boolean
  className?: string
}

export const PersonAvatar = memo(function PersonAvatar({
  seed,
  name,
  size = 40,
  photoUrl,
  asleep = false,
  className,
}: PersonAvatarProps) {
  useFaceStyles()
  const uid = useId().replace(/:/g, '')
  const clipId = `person-c-${uid}`
  const glossId = `person-g-${uid}`

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={asleep ? `${name}, offline` : name}
        width={size}
        height={size}
        className={className}
        style={{
          width: size, height: size, flexShrink: 0, borderRadius: '9999px', objectFit: 'cover',
          ...(asleep ? { opacity: 0.55, filter: 'grayscale(55%)' } : {}),
        }}
      />
    )
  }

  const t = personTraits(seed || name)
  const arms = t.wave ? ARMS.wave : ARMS.down
  // At 22px and under only the face window still reads, so zoom onto it.
  const zoom = size <= 22 ? 'translate(24 24) scale(1.9) translate(-24 -20)' : undefined

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={asleep ? `${name}, offline` : name}
      className={className}
      style={{ flexShrink: 0 }}
    >
      <defs>
        <clipPath id={clipId}><circle cx={24} cy={24} r={24} /></clipPath>
        <radialGradient id={glossId} cx="35%" cy="25%" r="85%">
          <stop offset="0" stopColor="#fff" stopOpacity={0.35} />
          <stop offset="0.55" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width={48} height={48} fill="var(--color-muted, rgba(128, 128, 128, 0.18))" />
        <g transform={zoom} opacity={asleep ? 0.55 : 1} style={asleep ? { filter: 'saturate(0.45)' } : undefined}>
          {arms.map((d) => (
            <g key={d}>
              <path d={d} fill={t.colour} />
              <path d={d} fill="#000" opacity={0.08} />
            </g>
          ))}
          <path d={BEAN} fill={t.colour} />
          <path d={BEAN} fill={`url(#${glossId})`} />
          <path d={BELLY_SHADE} fill="#000" opacity={0.1} />
          <path d={t.window} fill={CREAM} />
          <path d={t.window} fill="none" stroke="#000" strokeOpacity={0.06} strokeWidth={1} />
          {asleep ? (
            <path
              className="huma-snore"
              d="M19.9 20.4q1.5 1.6 3 0M25.1 20.4q1.5 1.6 3 0"
              stroke={INK}
              strokeWidth={1.2}
              strokeLinecap="round"
              fill="none"
            />
          ) : (
          /* The same occasional look and blink as employees, on its own timing. */
          <g className="huma-idle" style={idleTiming(seed || name)}>
            {t.pillEyes ? (
              <>
                <rect x={20.6} y={18.1} width={1.9} height={4} rx={0.95} fill={INK} transform="rotate(-8 21.5 20)" />
                <rect x={25.5} y={18.3} width={1.9} height={4} rx={0.95} fill={INK} transform="rotate(8 26.5 20)" />
              </>
            ) : (
              <>
                <circle cx={21.4} cy={20.3} r={1.35} fill={INK} />
                <circle cx={26.6} cy={20.3} r={1.35} fill={INK} />
              </>
            )}
          </g>
          )}
          <ellipse cx={16.5} cy={13} rx={1.6} ry={3} fill="#fff" opacity={0.45} transform="rotate(30 16.5 13)" />
        </g>
      </g>
      {/* Outside the clipped circle, in the corner, like an employee's. */}
      {asleep && size >= 26 && <Snooze />}
    </svg>
  )
})

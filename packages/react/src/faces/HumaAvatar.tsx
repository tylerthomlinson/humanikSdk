/**
 * COPIED from hos-frontend src/components/huma/HumaAvatar.tsx (2026-12-23), so a face in your app is the same
 * face as in the Humanik console. Change the original first, then copy it again. Local difference:
 * Tailwind classes became inline styles, the console colour variables have fallbacks, and the
 * animation CSS ships in faceStyles.ts. Array reads carry `!` for this package's
 * noUncheckedIndexedAccess (each index is in range by construction).
 */

/**
 * HumaAvatar — the face of an AI employee.
 *
 * ══ THE RULE THIS ENCODES ══
 *
 * AI employees get a face inside a halo; people are beans with a face window (PersonAvatar). Anywhere
 * a list mixes the two, you can tell a person from an employee without reading a label.
 *
 * ══ ANATOMY ══
 *
 *   halo   a ring that marks "AI employee" and carries state (sizes ≥ 22px)
 *   body   one of ~30 shapes from six families (shapes.ts), filled with a slice of the
 *          Humanik logo gradient
 *   eyes   ink dots or ovals; they glance while working and close while asleep
 *
 * ══ DERIVED, AND STABLE WHEN SHAPES ARE ADDED ══
 *
 * Everything comes from the employee's id (officeId) — nothing is stored, and the same
 * employee looks the same in the list, the header, a message and a mention, on every device.
 *
 * The shape is chosen by highest-random-weight hashing: each shape has a permanent key, the
 * employee scores every key, the highest wins. Adding a shape later moves only the employees
 * who now score highest on the new one (about 1 in N). A plain `hash % count` would reshuffle
 * almost everyone's face the day a shape is added. So: never rename or remove a shape key;
 * append new ones.
 *
 * `override` is the seam for a later "choose your look" preference — a stored shape key and
 * colour index win over the derived ones.
 *
 * ══ STATES ══
 *
 *   idle     faint ring
 *   working  a gradient arc turns around the ring; the eyes glance (no motion under
 *            prefers-reduced-motion)
 *   waking   an arc slowly filling the ring — the machine is booting
 *   asleep   dotted ring, eyes closed, body dimmed — the office's machine is scaled to zero
 *   error    a red arc — the machine or the agent reported an error
 *   needs    an amber arc — the employee is waiting on your approval
 *
 * The state comes from officeStatus.ts `toHumaState`, the same rule the Board's nodes use.
 *
 * ══ ACTIVITY (while working) ══
 *
 * `activity` says WHAT the employee is doing, from the tool it is using (activity.ts
 * `toolActivity`): eyes scan for a web search, step down for reading, a small bob for writing, a
 * lean and hop for sending, darting eyes for the browser, a pulsing halo for an integration,
 * orbiting echoes for sub-agents, a head shake when a step fails. The chat shows the matching word.
 */

import { memo, useId } from 'react'

import { SHAPES, shapeByKey, type HumaShape } from './shapes.js'
import { useFaceStyles } from './faceStyles.js'
import type { HumaActivity } from './activity.js'

export type HumaState = 'idle' | 'working' | 'waking' | 'asleep' | 'error' | 'needs'

/** The Humanik logo gradient. Each employee gets two neighbouring stops. */
export const HUMA_RAMP = ['#36D1F4', '#4C7BF3', '#6A5CFF', '#9B4DFF', '#D65CF2', '#F27AD8'] as const

const INK = '#17171A'

/** FNV-1a — small, stable, and spreads short ids well. */
export function humaHash(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export interface HumaOverride {
  /** A key from SHAPES. Unknown keys fall back to the derived shape. */
  shape?: string
  /** Index of the first gradient stop, 0 … HUMA_RAMP.length - 2. */
  colour?: number
}

export interface HumaTraits {
  shape: HumaShape
  from: string
  to: string
  /** The lighter-reading end, for text drawn in the employee's colour (mentions). */
  highlight: string
  ovalEyes: boolean
}

/** Highest-random-weight choice: stable when shapes are appended. Cached — ~30 hashes per id. */
const shapeCache = new Map<string, HumaShape>()
function pickShape(seed: string): HumaShape {
  const hit = shapeCache.get(seed)
  if (hit) return hit
  let best = SHAPES[0]!
  let bestScore = -1
  for (const s of SHAPES) {
    const score = humaHash(`${seed}|${s.key}`)
    if (score > bestScore) {
      bestScore = score
      best = s
    }
  }
  shapeCache.set(seed, best)
  return best
}

/** Every trait for an id. Exported so other surfaces (mentions, the Board) can match colours. */
export function humaTraits(seed: string, override?: HumaOverride): HumaTraits {
  const id = seed || 'huma'
  const h = humaHash(id)
  const maxStart = HUMA_RAMP.length - 2
  const start = override?.colour != null && override.colour >= 0 && override.colour <= maxStart
    ? override.colour
    : h % (maxStart + 1)
  const from = HUMA_RAMP[start]!
  const to = HUMA_RAMP[start + 1]!
  return {
    shape: (override?.shape && shapeByKey(override.shape)) || pickShape(id),
    from,
    to,
    highlight: start === 0 ? from : to,
    ovalEyes: ((h >>> 9) & 1) === 1,
  }
}

// ============================================================
// Parts
// ============================================================

/**
 * How long each idle cycle is, and where in it this face starts. Derived from the seed, so a list
 * of faces never glances or blinks in unison.
 */
export function idleTiming(seed: string): React.CSSProperties {
  const h = humaHash(`idle|${seed}`)
  const duration = 6 + (h % 5) // 6–10 s
  return { animationDuration: `${duration}s`, animationDelay: `-${(h >>> 4) % (duration * 1000)}ms` }
}

const EYE_MOTION: Partial<Record<HumaActivity, string>> = {
  thinking: 'huma-eyes-think',
  searching: 'huma-eyes-scan',
  reading: 'huma-eyes-read',
  browsing: 'huma-eyes-dart',
}

function Eyes({ y, spacing, oval, state, seed, activity }: { y: number; spacing: number; oval: boolean; state: HumaState; seed: string; activity?: HumaActivity }) {
  const l = 24 - spacing
  const r = 24 + spacing
  if (state === 'asleep') {
    // Closed, bobbing gently in time with the z's — snoring.
    return (
      <path
        className="huma-snore"
        d={`M${l - 2.6} ${y}q2.6 2.4 5.2 0M${r - 2.6} ${y}q2.6 2.4 5.2 0`}
        stroke={INK}
        strokeWidth={1.9}
        strokeLinecap="round"
        fill="none"
      />
    )
  }
  const eye = (x: number) => oval
    ? <ellipse cx={x} cy={y} rx={1.9} ry={3} fill={INK} />
    : <circle cx={x} cy={y} r={2.3} fill={INK} />
  // Working: a busy side-to-side glance. Anything else awake: an occasional look and blink.
  const working = state === 'working'
  const motion = working ? (activity && EYE_MOTION[activity]) || 'huma-glance' : 'huma-idle'
  return (
    <g className={motion} style={working ? undefined : idleTiming(seed)}>
      {eye(l)}
      {eye(r)}
    </g>
  )
}

/**
 * Three small z's drifting up and fading, one after another, above a sleeping employee. Drawn
 * in the avatar's own box, top right, outside the dimmed body so they stay readable. Each has
 * its own resting position, so with motion switched off they still read as "z z z".
 */
export function Snooze() {
  return (
    <g fill="var(--color-foreground, currentColor)" fontFamily="ui-sans-serif, system-ui, sans-serif" fontWeight={700} aria-hidden>
      <text x={33} y={17} fontSize={7} className="huma-z" opacity={0.75}>z</text>
      <text x={37} y={11} fontSize={8.5} className="huma-z huma-z-2" opacity={0.6}>z</text>
      <text x={41.5} y={5.5} fontSize={10} className="huma-z huma-z-3" opacity={0.45}>z</text>
    </g>
  )
}

function Halo({ state, gradientId, activity }: { state: HumaState; gradientId: string; activity?: HumaActivity }) {
  const base = (
    <circle
      cx={24} cy={24} r={23} fill="none"
      stroke="var(--color-border, rgba(128, 128, 128, 0.35))" strokeWidth={1.2}
      strokeDasharray={state === 'asleep' ? '2 4' : undefined}
    />
  )
  if (state === 'working' && activity === 'failed') {
    return (
      <>
        {base}
        <circle cx={24} cy={24} r={23} fill="none" stroke="var(--huma-red, #ef4444)" strokeWidth={2} className="huma-halo-flash" />
      </>
    )
  }
  if (state === 'working' && activity === 'calling') {
    return (
      <>
        {base}
        <circle cx={24} cy={24} r={23} fill="none" stroke={`url(#${gradientId})`} strokeWidth={1.8} className="huma-halo-pulse" />
        <g className="huma-halo-spin">
          <circle cx={24} cy={24} r={23} fill="none" stroke={`url(#${gradientId})`} strokeWidth={1.8} strokeDasharray="34 111" strokeLinecap="round" />
        </g>
      </>
    )
  }
  if (state === 'working') {
    return (
      <>
        {base}
        <g className="huma-halo-spin">
          <circle cx={24} cy={24} r={23} fill="none" stroke={`url(#${gradientId})`} strokeWidth={1.8} strokeDasharray="34 111" strokeLinecap="round" />
        </g>
      </>
    )
  }
  if (state === 'waking') {
    return (
      <>
        {base}
        <circle cx={24} cy={24} r={23} fill="none" stroke={`url(#${gradientId})`} strokeWidth={1.8} strokeLinecap="round" className="huma-halo-wake" transform="rotate(-90 24 24)" />
      </>
    )
  }
  if (state === 'error') {
    return (
      <>
        {base}
        <circle cx={24} cy={24} r={23} fill="none" stroke="var(--huma-red, #ef4444)" strokeWidth={2.2} strokeDasharray="30 115" strokeDashoffset={-58} strokeLinecap="round" />
      </>
    )
  }
  if (state === 'needs') {
    return (
      <>
        {base}
        <circle cx={24} cy={24} r={23} fill="none" stroke="var(--huma-amber, #f5b544)" strokeWidth={2.2} strokeDasharray="38 107" strokeDashoffset={-4} strokeLinecap="round" />
      </>
    )
  }
  return base
}

const BODY_MOTION: Partial<Record<HumaActivity, string>> = {
  writing: 'huma-body-type',
  sending: 'huma-body-send',
  failed: 'huma-body-shake',
}

// ============================================================
// Component
// ============================================================

export interface HumaAvatarProps {
  /** The employee's id (officeId). Everything about the face comes from it. */
  seed: string
  size?: number
  state?: HumaState
  /** Accessible name — the employee's display name. */
  label?: string
  /** A stored preference that wins over the derived look. */
  override?: HumaOverride
  /** Force the halo on or off. Default: on at 22px and above, where it stays legible. */
  halo?: boolean
  /** While working: what it is doing (activity.ts). Changes the eyes, the body and the halo. */
  activity?: HumaActivity
  className?: string
}

export const HumaAvatar = memo(function HumaAvatar({
  seed,
  size = 40,
  state = 'idle',
  label,
  override,
  halo,
  activity,
  className,
}: HumaAvatarProps) {
  useFaceStyles()
  const t = humaTraits(seed, override)
  const uid = useId().replace(/:/g, '')
  const fillId = `huma-f-${uid}`
  const haloId = `huma-h-${uid}`
  const withHalo = halo ?? size >= 22
  const shape = t.shape.build(seed)
  const stateLabel = { idle: '', working: ', working', waking: ', waking up', asleep: ', asleep', error: ', has an error', needs: ', needs you' }[state]

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={`${label ?? 'Huma'} (huma${stateLabel})`}
      className={className}
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={fillId} gradientUnits="userSpaceOnUse" x1={6} y1={4} x2={42} y2={44}>
          <stop offset="0" stopColor={t.from} />
          <stop offset="1" stopColor={t.to} />
        </linearGradient>
        <linearGradient id={haloId} x1={0} y1={0} x2={1} y2={0}>
          <stop offset="0" stopColor={t.from} stopOpacity={0} />
          <stop offset="1" stopColor={t.to} />
        </linearGradient>
      </defs>

      {withHalo && <Halo state={state} gradientId={haloId} activity={state === 'working' ? activity : undefined} />}

      {/* Sub-agents: two small echoes of the face circling it. */}
      {state === 'working' && activity === 'delegating' && withHalo && (
        <g className="huma-orbit" aria-hidden>
          <circle cx={24} cy={2.5} r={2.6} fill={t.from} />
          <circle cx={24} cy={45.5} r={2} fill={t.to} opacity={0.8} />
        </g>
      )}

      <g transform={withHalo ? 'translate(24 24) scale(0.8) translate(-24 -24)' : undefined}>
        <g
          opacity={state === 'asleep' ? 0.55 : 1}
          style={state === 'asleep' ? { filter: 'saturate(0.45)' } : undefined}
          className={state === 'working' ? BODY_MOTION[activity ?? 'thinking'] : undefined}
        >
          <g fill={`url(#${fillId})`}>
            {shape.parts.map((d, i) => <path key={i} d={d} />)}
          </g>
          {shape.inset && <path d={shape.inset} fill="#fff" fillOpacity={0.16} />}
          <Eyes y={shape.eyeY} spacing={shape.eyeSpacing} oval={t.ovalEyes} state={state} seed={seed} activity={activity} />
        </g>
      </g>

      {/* Only where there is room to read them: list size and up. */}
      {state === 'asleep' && size >= 26 && <Snooze />}
    </svg>
  )
})

// ============================================================
// Initials (for things that are neither a person nor an employee)
// ============================================================

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0]!
  if (parts.length === 1) return first.slice(0, 2).toUpperCase()
  return ((first[0] ?? '') + (parts[parts.length - 1]![0] ?? '')).toUpperCase()
}

/**
 * Initials on a neutral disc — for a channel with no member data, or anything else that is
 * not a person or an employee. People are drawn by PersonAvatar (./PersonAvatar.tsx).
 */
export const InitialsAvatar = memo(function InitialsAvatar({
  name,
  size = 40,
  className,
}: {
  name: string
  size?: number
  className?: string
}) {
  return (
    <span
      role="img"
      aria-label={name}
      className={className}
      style={{
        display: 'inline-flex', flexShrink: 0, userSelect: 'none', alignItems: 'center', justifyContent: 'center',
        borderRadius: '9999px', background: 'var(--huma-muted, rgba(128,128,128,0.18))', fontWeight: 500,
        color: 'inherit', opacity: 0.8,
        width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)),
      }}
    >
      {initialsOf(name)}
    </span>
  )
})

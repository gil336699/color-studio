// Walking through colour: how a hand's movement becomes a colour, and how the gamut wall stops it. Pure, so the
// mapping can be tested without a browser.
//   Sideways turns the hue, up and down changes the lightness, scroll or pinch asks for more or less chroma.
//   Asking past the wall keeps the colour at the wall (and says so once); letting go settles back onto it.
import { makeSwatch, nameOf, oklchToOklab, valueOf, type Gamut, type Oklch } from '../../engine'
import { clamp, wrap } from '../shared/kit'

/** The most chroma the wall allows at OKLab lightness l and hue h. */
export type CMax = (l: number, h: number) => number

/** Degrees of hue per pixel dragged sideways. */
export const HUE_PER_PX = 0.32
/** OKLab lightness per pixel dragged up. */
export const L_PER_PX = 0.0016
/** Chroma per pixel of wheel scroll (scrolling up asks for more). */
export const C_PER_WHEEL = 0.0005
/** Chroma per pixel the two fingers of a pinch spread apart. */
export const C_PER_PINCH = 0.0006
/** Degrees of hue per degree the phone is turned (tilt). */
export const HUE_PER_TILT = 2
/** Chroma per press of + or −. */
export const C_PER_KEY = 0.01
export const L_MIN = 0.01
export const L_MAX = 0.995
/** How far past the wall the chroma asked for must go before the room says it is at the wall. */
export const PUSH_SLACK = 0.004

export interface Walk {
  /** The colour you stand in. Its hue is always a number, even for greys, so walking out of a grey keeps a direction. */
  readonly here: Oklch
  /** The chroma you are asking for; may be past the wall while you push. */
  readonly want: number
  /** True while you push past the wall. */
  readonly pushing: boolean
}

/** A hue that is always a number: greys (hue NaN) keep `fallback`. */
export const hueOf = (p: Oklch, fallback = 0): number => (Number.isFinite(p.h) ? wrap(p.h) : wrap(fallback))

/** Stand in a colour. */
export function standIn(p: Oklch, fallbackHue = 0): Walk {
  return { here: { l: p.l, c: Math.max(0, p.c), h: hueOf(p, fallbackHue) }, want: Math.max(0, p.c), pushing: false }
}

/** A drag of dx, dy pixels (screen y grows down) as a change of hue and lightness. */
export const dragStep = (dx: number, dy: number): { dh: number; dl: number } => ({ dh: dx * HUE_PER_PX, dl: -dy * L_PER_PX })

/**
 * One step: turn the hue by dh, change lightness by dl, ask for dc more chroma. The chroma stays inside the wall.
 * Moving hue or lightness while at the wall rides along it. `bumped` is true on the step you first push past it.
 */
export function step(w: Walk, dh: number, dl: number, dc: number, cMax: CMax): Walk & { bumped: boolean } {
  const capHere = cMax(w.here.l, w.here.h)
  const wasAtWall = w.here.c >= capHere - 1e-4 && w.here.c > 0.02
  const l = clamp(w.here.l + dl, L_MIN, L_MAX)
  const h = wrap(w.here.h + dh)
  const cap = Math.max(0, cMax(l, h))
  let want = w.want
  if (dc !== 0) want = Math.max(0, want + dc)
  else if (wasAtWall) want = cap
  const c = Math.min(want, cap)
  const pushing = want > cap + PUSH_SLACK
  return { here: { l, c, h }, want, pushing, bumped: pushing && !w.pushing }
}

/** When you let go past the wall, the room eases back onto it. */
export function settle(w: Walk, cMax: CMax): Walk {
  const cap = cMax(w.here.l, w.here.h)
  return w.want > cap ? { here: w.here, want: cap, pushing: false } : w
}

/** The colour one step away, for the hints at the edges of the room. Chroma never grows past yours or the wall. */
export function neighbour(here: Oklch, dh: number, dl: number, cMax: CMax): Oklch {
  const l = clamp(here.l + dl, 0.02, 0.99)
  const h = wrap(here.h + dh)
  return { l, h, c: Math.min(here.c, cMax(l, h)) }
}

/** Distance in OKLab. */
export function distance(a: Oklch, b: Oklch): number {
  const [l1, a1, b1] = oklchToOklab(a)
  const [l2, a2, b2] = oklchToOklab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

/** Closer than this, an update is the app echoing the colour the room sent. */
export const ECHO = 0.002
/** Further than this, the room fades to the new colour instead of jumping (an undo, a shuffle, an edit elsewhere). */
export const FADE_AT = 0.08

export type Arrival = 'door' | 'fade' | 'jump' | 'none'

/**
 * How the room follows the app's state. Another colour selected: walk through its door. The same colour changed
 * elsewhere: fade when it moved far, jump when it moved a little (an arrow key). While the hand is still walking, the
 * hand is the truth; the app gets the final colour when the walk ends.
 */
export function arrival(prevIndex: number, nextIndex: number, shown: Oklch, incoming: Oklch, walking: boolean): Arrival {
  if (prevIndex !== nextIndex) return 'door'
  if (walking) return 'none'
  const d = distance(shown, incoming)
  if (d < ECHO) return 'none'
  return d > FADE_AT ? 'fade' : 'jump'
}

/** The undo step's text for a walk: "Terracotta, value 52". */
export const walkText = (p: Oklch): string => `${nameOf(p)}, value ${Math.round(valueOf(p))}`

const SCREENS = new Set(['sRGB', 'Display P3'])

/** The note shown when you push past the wall: a bold lead and the rest. The wall is the screen, or the press in CMYK. */
export function wallNote(p: Oklch, wallLabel: string): readonly [string, string] {
  const screen = SCREENS.has(wallLabel)
  const where = screen ? 'on this screen' : 'in print'
  const rest = `At value ${Math.round(valueOf(p))}, ${nameOf(p).toLowerCase()} can't get more vivid ${where}.${wallLabel === 'sRGB' ? ' A P3 screen reaches further for most hues.' : ''}`
  return [`The ${wallLabel} wall.`, rest]
}

/** True when the colour you stand in is already in the palette as another colour, so keeping it again would only add a twin. */
export function alreadyKept(here: Oklch, colors: readonly { readonly hex: string }[], standingIn: number, gamut: Gamut): boolean {
  const hex = makeSwatch(here, gamut).hex
  return colors.some((c, i) => i !== standingIn && c.hex === hex)
}

/** The readout under the colour's name. */
export const readout = (p: Oklch): string => `value ${Math.round(valueOf(p))} · chroma ${p.c.toFixed(3)} · hue ${Math.round(wrap(p.h))}°`

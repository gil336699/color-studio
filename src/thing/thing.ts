// Bring a thing: a real object is held in front of the screen and slid over a map of colours until its edge disappears.
// The eye does the measuring, so no camera is used. A colour has three sides and a screen has two: each step shows one
// flat cut through the colours, round the last answer, and smaller than the one before.
import { colorAt, type Spot } from '../recall/recall'
import { deltaEOK, oklchToOklab, type Oklch } from '../engine'

type Side = 'x' | 'y' | 'vivid'
/** One cut: which side of the colour runs across, which one up, and how far each reaches either way from the last answer. */
export interface Cut { readonly across: Side; readonly up: Side; readonly wide: number; readonly tall: number }
type Wall = (l: number, h: number) => number

/** Where the search starts: the middle of everything, half vivid, so that most things come close somewhere. */
export const START: Spot = { x: 0.5, y: 0.5, vivid: 0.5 }
/** Every hue and value; then how vivid; then the value closer. Worked through for ten everyday colours with an unsteady eye
 *  (thing.test.ts), three cuts end within 0.03 (ΔE OK) of the thing, so a fourth is by choice. */
export const CUTS: readonly Cut[] = [
  { across: 'x', up: 'y', wide: 0.5, tall: 0.5 },
  { across: 'x', up: 'vivid', wide: 0.17, tall: 0.5 },
  { across: 'vivid', up: 'y', wide: 0.3, tall: 0.14 },
]
/** After the last one, by choice: hue and vividness closer, then value and vividness, smaller each time. */
const CLOSER: readonly Cut[] = [{ across: 'x', up: 'vivid', wide: 0.06, tall: 0.2 }, { across: 'vivid', up: 'y', wide: 0.18, tall: 0.08 }]
export function cutAt(step: number): Cut {
  const c = CUTS[step]
  if (c) return c
  const more = step - CUTS.length, k = 0.6 ** Math.floor(more / 2), from = CLOSER[more % 2]!
  return { ...from, wide: from.wide * k, tall: from.tall * k }
}
/** The start of a window of this half width round `mid`, moved inside 0 to 1. Hue goes round, so its window never has to move. */
const low = (mid: number, half: number, side: Side) => (side === 'x' ? mid - half : Math.min(1 - 2 * half, Math.max(0, mid - half)))

/** The colour's place at a point of the map, 0 to 1 from the left and from the top. Light and vivid are up. */
export function spotAt(cut: Cut, from: Spot, px: number, py: number): Spot {
  const at = (side: Side, half: number, t: number) => {
    const v = low(from[side], half, side) + 2 * half * t
    return side === 'x' ? ((v % 1) + 1) % 1 : Math.min(1, Math.max(0, v))
  }
  return { ...from, [cut.across]: at(cut.across, cut.wide, px), [cut.up]: at(cut.up, cut.tall, cut.up === 'y' ? py : 1 - py) }
}
/** Where the last answer stands on the next map: the ring starts there. */
export function pointOf(cut: Cut, from: Spot): { x: number; y: number } {
  const t = (side: Side, half: number) => Math.min(1, Math.max(0, (from[side] - low(from[side], half, side)) / (2 * half)))
  const up = t(cut.up, cut.tall)
  return { x: t(cut.across, cut.wide), y: cut.up === 'y' ? up : 1 - up }
}
export const colourOf = (cut: Cut, from: Spot, px: number, py: number, wall: Wall): Oklch => colorAt(spotAt(cut, from, px, py), wall)

/** Two things this close are the same colour again. */
const SAME = 0.02
export const isNew = (c: Oklch, had: readonly Oklch[]): boolean => had.every((d) => deltaEOK(oklchToOklab(c), oklchToOklab(d)) > SAME)

// Step back: pairs of the palette's colours stand as fine stripes, and the person walks away until they melt. The eye
// loses fine detail in hue sooner than fine detail in light and dark (Mullen 1985), so the pairs that go first are the
// ones close in value. This is which pairs to show, what to say about the one that went, and how to part it.
import { cMax, lightnessFor, valueOf, type Gamut, type Oklch } from '../engine'

export type Duo = readonly [number, number]
/** Pairs on the screen at once: enough to compare, few enough to remember while walking. */
export const MOST_PAIRS = 6
/** Two values this far apart hold for longer: clearly more than the 8 the grey check asks for. */
export const PARTED = 14
/** The room every other colour keeps from the two that move: the grey check's step. */
const ROOM = 8
const LIGHTEST = 97, DARKEST = 6

/** The exact gap, for sorting. */
const gap = (cs: readonly Oklch[], [i, j]: Duo) => Math.abs(valueOf(cs[i]!) - valueOf(cs[j]!))

/** The pairs to show: the three closest in value, then others spread evenly up to the farthest. `keep` is always there. */
export function duosOf(cs: readonly Oklch[], keep: Duo | null = null, most = MOST_PAIRS): Duo[] {
  const all: Duo[] = []
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) all.push([i, j])
  all.sort((a, b) => gap(cs, a) - gap(cs, b))
  if (all.length <= most) return all
  const near = Math.ceil(most / 2), rest = most - near
  const out = all.slice(0, near)
  for (let k = 1; k <= rest; k++) out.push(all[near - 1 + Math.round((k * (all.length - near)) / rest)]!)
  if (keep && !out.some((d) => d[0] === keep[0] && d[1] === keep[1])) out[near - 1] = keep
  return out
}

/** The same colour at another value, as vivid as before where there is room. */
function moved(c: Oklch, value: number, gamut: Gamut): Oklch {
  let p = { ...c, l: lightnessFor(c, value) }
  for (let k = 0; k < 3; k++) { const m = { ...p, c: Math.min(c.c, cMax(p.l, c.h, gamut) * 0.98) }; p = { ...m, l: lightnessFor(m, value) } }
  return p
}

/** The gap as it is said and as it is judged: from the whole numbers on the screen, so the words and the button agree. */
export const gapOf = (cs: readonly Oklch[], [i, j]: Duo): number => Math.abs(Math.round(valueOf(cs[i]!)) - Math.round(valueOf(cs[j]!)))

export interface PartBy {
  readonly locked: readonly boolean[]
  readonly gamut?: Gamut
  /** The press's range: the values stay inside what it can print. */
  readonly fit?: ((c: Oklch) => Oklch) | undefined
  /** The checks that passed before and would not pass with these colours. */
  readonly loses?: (p: readonly Oklch[]) => readonly string[]
}
export interface Parted { readonly colors: Oklch[]; readonly loses: readonly string[] }
/** Moves tried before settling for one that costs a check. Fitting to the press is slow, so fewer there. */
const TRIES = 40, TRIES_PRESS = 10

/**
 * The palette with this pair's values moved apart, by the smallest move that keeps clear of the other colours, keeps the
 * order from light to dark where it can, and costs no check that passed. A locked colour stays. Null when nothing can
 * move, or they are far enough apart already.
 */
export function part(cs: readonly Oklch[], duo: Duo, by: PartBy): Parted | null {
  const [i, j] = duo, { locked, gamut = 'srgb', fit } = by
  if (gapOf(cs, duo) >= PARTED || (locked[i] && locked[j])) return null
  const vs = cs.map(valueOf), others = vs.filter((_, k) => k !== i && k !== j), vi = vs[i]!, vj = vs[j]!
  const at = (k: number, v: number) => { if (v === vs[k]) return cs[k]!; const m = moved(cs[k]!, v, gamut); return fit ? fit(m) : m }
  // Where each may go: its own value (so pure white can stay white), and every whole value it can be shown or printed at.
  const places = (k: number): number[] => {
    if (locked[k]) return [vs[k]!]
    const lo = fit ? Math.ceil(valueOf(at(k, DARKEST))) : DARKEST, hi = fit ? Math.floor(valueOf(at(k, LIGHTEST))) : LIGHTEST
    return [vs[k]!, ...Array.from({ length: Math.max(0, hi - lo + 1) }, (_, n) => lo + n)]
  }
  const crowd = (v: number) => others.reduce((a, o) => a + Math.max(0, ROOM - Math.abs(v - o)) ** 2, 0)
  const passed = (from: number, to: number) => others.filter((o) => (o - from) * (o - to) < 0).length
  const all: { a: number; b: number; cost: number }[] = []
  const forI = places(i), forJ = places(j)
  for (const a of forI) for (const b of forJ) {
    if (Math.abs(Math.round(a) - Math.round(b)) < PARTED) continue
    const swap = (vi - vj) * (a - b) < 0 ? 1 : 0
    all.push({ a, b, cost: (a - vi) ** 2 + (b - vj) ** 2 + 12 * (crowd(a) + crowd(b)) + 150 * (passed(vi, a) + passed(vj, b) + swap) })
  }
  all.sort((x, y) => x.cost - y.cost)
  let first: Parted | null = null
  const tried: { a: number; b: number }[] = []
  for (const { a, b } of all) {
    if (tried.some((t) => Math.abs(t.a - a) < 2 && Math.abs(t.b - b) < 2)) continue
    if (tried.push({ a, b }) > (fit ? TRIES_PRESS : TRIES)) break
    const colors = cs.map((c, k) => (k === i ? at(i, a) : k === j ? at(j, b) : c))
    if (gapOf(colors, duo) < PARTED) continue
    const loses = by.loses?.(colors) ?? []
    if (!loses.length) return { colors, loses }
    first ??= { colors, loses }
  }
  return first
}

/** The first other colour that one of the two has passed in value on its way, as [the one that moved, the other, whether it is the lighter one now]. */
export function passedBy(before: readonly Oklch[], after: readonly Oklch[], duo: Duo): readonly [number, number, boolean] | null {
  const v = before.map(valueOf), w = after.map(valueOf)
  for (const k of duo) for (let o = 0; o < v.length; o++) if (!duo.includes(o) && (v[k]! - v[o]!) * (w[k]! - w[o]!) < 0 && Math.round(w[k]!) !== Math.round(w[o]!)) return [k, o, w[k]! > w[o]!]
  return null
}

/** What the person's eyes found, told with the two values. True for whichever pair they touch. `least` is the smallest gap on the screen. */
export function tellDuo(cs: readonly Oklch[], names: readonly string[], duo: Duo, least: number, only = false): string {
  const [i, j] = duo, v = Math.round(valueOf(cs[i]!)), w = Math.round(valueOf(cs[j]!)), d = gapOf(cs, duo)
  const two = `${names[i] ?? ''} and ${names[j] ?? ''}`
  if (d < ROOM) return `${two}: ${d === 0 ? `both are value ${v}` : `values ${v} and ${w}, only ${d} apart`}. In fine detail the eye loses hue first, and light and dark last.`
  if (d < PARTED) return `${two}: values ${v} and ${w}, ${d} apart. That is not much from far away.`
  if (only) return `${two}: values ${v} and ${w}, ${d} apart. Your two colours are well apart already.`
  if (d <= least + 3) return `${two}: values ${v} and ${w}, ${d} apart. No pair here is much closer, so your colours are well apart already.`
  return `${two}: values ${v} and ${w}, ${d} apart. That is a lot: pairs with closer values usually melt sooner.`
}

/** How wide a stripe is, in the screen's own dots, for the slider's place (0 wide, 1 fine). Never less than one dot. */
export const WIDEST = 8
export const stripe = (t: number, dpr: number): number => Math.max(1, Math.round(WIDEST * dpr * (1 / (WIDEST * Math.max(1, dpr))) ** Math.min(1, Math.max(0, t))))
/** Where the slider starts: stripes about 4 px wide, which melt a few steps away. */
export const startAt = (dpr: number): number => Math.log(2) / Math.log(WIDEST * Math.max(1, dpr))

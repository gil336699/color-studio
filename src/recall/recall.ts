// What stays: the palette is taken away, and the person puts back the colours they remember. The place on the picture is
// the colour (up is light, left to right goes round the hues), so nothing on the screen gives a hint. What they forgot is
// gone, and what came back, as they remember it, is the palette.
import { deltaEOK2, lightnessFor, nameOf, oklchToOklab, valueOf, type Oklch } from '../engine'

/** A colour put back: where it is on the picture (0 to 1 each way) and how vivid (0 grey, 1 the most the screen or press can show). */
export interface Spot { readonly x: number; readonly y: number; readonly vivid: number }
type Wall = (l: number, h: number) => number

/** The value at the top and at the bottom of the picture. */
export const TOP = 97, BOTTOM = 6
const clamp = (v: number) => Math.min(1, Math.max(0, v))

export function colorAt(s: Spot, wall: Wall): Oklch {
  const h = clamp(s.x) * 360 % 360, v = TOP + (BOTTOM - TOP) * clamp(s.y)
  // Chroma changes what lightness gives a value, and lightness how much chroma there is room for: three times round settles both.
  let l = lightnessFor({ l: v / 100, c: 0, h }, v), c = 0
  for (let k = 0; k < 3; k++) { c = clamp(s.vivid) * wall(l, h); l = lightnessFor({ l, c, h }, v) }
  return { l, c: Math.min(c, wall(l, h)), h }
}

/** The colour of each spot as it will land. Fitting to the press takes a few milliseconds a colour, so a spot that did not move is not worked out again. */
export function colorsWith(wall: Wall, fit?: (c: Oklch) => Oklch): (s: Spot) => Oklch {
  const seen = new WeakMap<Spot, Oklch>()
  return (s) => {
    const had = seen.get(s)
    if (had) return had
    const c = colorAt(s, wall), made = fit ? fit(c) : c
    seen.set(s, made)
    return made
  }
}

/** Farther apart than this (ΔE OK2, where hue and chroma count double: a navy is no brown, however dark both are), a colour
 *  put back is not one of the old ones. */
const STRANGER = 0.17

export interface Memory {
  /** For each colour that was there: which one put back stands for it, or null when it is forgotten. */
  readonly of: readonly (number | null)[]
  /** Put back, but never there. */
  readonly extra: readonly number[]
}
/** Pairs what was put back with what was there so that all the distances together are smallest. Small lists, so every way is tried. */
export function matchUp(was: readonly Oklch[], back: readonly Oklch[]): Memory {
  const a = was.map(oklchToOklab), b = back.map(oklchToOklab), n = a.length, size = 1 << n
  // best[set of old colours taken] after the first k put back.
  let best = new Float64Array(size).fill(Infinity)
  best[0] = 0
  const trail: Int8Array[] = []
  for (const q of b) {
    const next = new Float64Array(size).fill(Infinity), from = new Int8Array(size).fill(-1)
    for (let set = 0; set < size; set++) {
      const so = best[set] ?? Infinity
      if (so === Infinity) continue
      if (so + STRANGER < (next[set] ?? Infinity)) { next[set] = so + STRANGER; from[set] = -1 }
      for (let i = 0; i < n; i++) {
        const p = a[i]
        if (!p || set & (1 << i)) continue
        const d = deltaEOK2(p, q), to = set | (1 << i)
        if (d < STRANGER && so + d < (next[to] ?? Infinity)) { next[to] = so + d; from[to] = i }
      }
    }
    best = next
    trail.push(from)
  }
  let set = 0
  best.forEach((v, i) => { if (v < (best[set] ?? Infinity)) set = i })
  const of: (number | null)[] = was.map(() => null), extra: number[] = []
  for (let k = b.length - 1; k >= 0; k--) {
    const i = trail[k]?.[set] ?? -1
    if (i < 0) extra.unshift(k); else { of[i] = k; set &= ~(1 << i) }
  }
  return { of, extra }
}

/** What stayed, as a palette: in the old order, each with the room it had; one that is new gets the smallest room. `fixed`: locked colours,
 *  which stay as they are, remembered or not. */
export function paletteOf(back: readonly Oklch[], shares: readonly number[], m: Memory, fixed: readonly (Oklch | null)[] = [], most = 12): { colors: Oklch[]; shares: number[] } {
  const colors: Oklch[] = [], sh: number[] = []
  m.of.forEach((k, i) => { const c = fixed[i] ?? (k === null ? undefined : back[k]); if (c) { colors.push(c); sh.push(Math.max(0.03, shares[i] ?? 0)) } })
  const least = sh.length ? Math.min(...sh) : 1
  for (const k of m.extra) { const c = back[k]; if (c && colors.length < most) { colors.push(c); sh.push(least) } }
  const sum = sh.reduce((x, y) => x + y, 0) || 1
  return { colors, shares: sh.map((v) => v / sum) }
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** What memory did, in plain words, all of it measured. A locked colour is never called gone: it stays in the palette. */
export function tell(was: readonly Oklch[], back: readonly Oklch[], m: Memory, locked: readonly boolean[] = []): string {
  const n = was.length, kept = m.of.filter((k) => k !== null).length, gone = was.filter((_, i) => m.of[i] === null && !locked[i])
  const names = gone.map(nameOf)
  const first = kept === n ? (n === 2 ? 'Both came back.' : `All ${WORDS[n]} came back.`)
    : kept === 0 ? 'None of them came back.'
      : `${WORDS[kept]?.replace(/^./, (x) => x.toUpperCase())} of ${WORDS[n]} came back.${names.length === 1 ? ` ${names[0]} is gone.` : names.length === 2 && names[0] !== names[1] ? ` ${names[0]} and ${names[1]} are gone.` : ''}`
  let dv = 0, dc = 0, av = 0, ac = 0, dh = 0, far = 0
  m.of.forEach((k, i) => {
    const a = was[i], b = k === null ? undefined : back[k]
    if (!a || !b) return
    const v = valueOf(b) - valueOf(a), c = b.c - a.c
    dv += v / kept; dc += c / kept; av += Math.abs(v) / kept; ac += Math.abs(c) / kept
    if (a.c > 0.03 && b.c > 0.03) dh += Math.abs(((b.h - a.h + 540) % 360) - 180) / kept
    far = Math.max(far, deltaEOK2(oklchToOklab(a), oklchToOklab(b)))
  })
  // Said only when most of them went the same way: one lighter and one darker is neither.
  const most = (sum: number, all: number, least: number) => Math.abs(sum) > least && Math.abs(sum) > 0.6 * all
  const drift = [most(dv, av, 4) ? (dv > 0 ? 'lighter' : 'darker') : '', most(dc, ac, 0.02) ? (dc > 0 ? 'more vivid' : 'greyer') : ''].filter(Boolean).join(' and ')
  const it = kept === 1 ? 'it' : 'they'
  const second = !kept ? '' : far < 0.05 ? ` Close to how ${it} ${kept === 1 ? 'was' : 'were'}.` : drift ? ` In your memory ${it} ${kept === 1 ? 'is' : 'are'} ${drift}.`
    : dh > 12 ? ` In your memory ${kept === 1 ? 'its hue' : 'their hues'} moved.` : ` Not quite as ${it} ${kept === 1 ? 'was' : 'were'}.`
  return `${first}${second}${m.extra.length ? ` ${m.extra.length === 1 ? 'One is' : `${WORDS[m.extra.length]?.replace(/^./, (x) => x.toUpperCase())} are`} new.` : ''}`
}

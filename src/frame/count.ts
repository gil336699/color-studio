// How many colours. "One more" and "one fewer" for any palette (a scene's, a rule's, pasted, edited): the others stay
// exactly as they are, and locked colours are never the one that goes. Pure, so it is tested.
import { at, deltaEOK, fitted, normalShares, oklchToOklab, rgbToOklab, simulate, valueOf, type ChromaWall, type Gamut, type Oklab, type Oklch } from '../engine'
import type { Pal } from './types'

export const MIN_COUNT = 2
export const MAX_COUNT = 12

/** `between`: the new colour is a step between two of yours. `apart`: as far from all of them as it can be (charts). */
export type Adding = 'between' | 'apart'

const turnTo = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180
const hueOf = (p: Oklch) => (Number.isFinite(p.h) ? p.h : 0)
/** A colour this grey has no hue worth keeping. */
const GREY = 0.02

/**
 * A colour half way between two, for a palette: value and chroma meet in the middle. Hues meet too when they are
 * neighbours; when they are far apart (orange and blue), the middle would be a hue the palette never had, or mud, so the
 * new colour keeps the hue of the more vivid one.
 */
function middle(a: Oklch, b: Oklch, gamut: Gamut): Oklch {
  const strong = a.c >= b.c ? a : b, weak = strong === a ? b : a
  const d = turnTo(hueOf(strong), hueOf(weak))
  const h = weak.c < GREY || Math.abs(d) > 75 ? hueOf(strong) : hueOf(strong) + d / 2
  return at((valueOf(a) + valueOf(b)) / 2, h, 1, gamut, undefined, (a.c + b.c) / 2)
}

/** Where the new colour goes in the list, the colour itself and its share. */
interface Newcomer { readonly index: number; readonly lch: Oklch; readonly share: number }

function between(pal: Pal, gamut: Gamut): Newcomer {
  const cs = pal.colors, sh = pal.shares
  const labs = cs.map(oklchToOklab)
  const order = cs.map((_, i) => i).sort((i, j) => valueOf(cs[j]!) - valueOf(cs[i]!))
  const cand: (Newcomer & { score: number })[] = []
  const add = (index: number, lch: Oklch, share: number, k = 1) => {
    const lab = oklchToOklab(lch)
    cand.push({ index, lch, share, score: k * Math.min(...labs.map((x) => deltaEOK(x, lab))) })
  }
  for (let k = 0; k + 1 < order.length; k++) {
    const i = order[k]!, j = order[k + 1]!
    // Beside its neighbour in the strip, on the side the other one is.
    add(i < j ? i + 1 : i, middle(cs[i]!, cs[j]!, gamut), ((sh[i] ?? 0) + (sh[j] ?? 0)) / 2)
  }
  // Past the lightest or the darkest: only when the steps between are already small, since it widens the palette's range.
  const top = order[0]!, end = order[order.length - 1]!
  const past = (i: number, value: number) => at(value, hueOf(cs[i]!), 1, gamut, undefined, cs[i]!.c * 0.8)
  add(top <= end ? top : top + 1, past(top, Math.min(97, valueOf(cs[top]!) + 14)), (sh[top] ?? 0) / 2, 0.5)
  add(end >= top ? end + 1 : end, past(end, Math.max(7, valueOf(cs[end]!) - 14)), (sh[end] ?? 0) / 2, 0.5)
  return cand.reduce((b, c) => (c.score > b.score ? c : b))
}

/** A colour as three kinds of eye see it: normal, green-blind and red-blind. */
const eyes = (p: Oklch): readonly Oklab[] => { const { rgb } = fitted(p, 'srgb'); return [rgbToOklab(rgb), rgbToOklab(simulate(rgb, 'deutan')), rgbToOklab(simulate(rgb, 'protan'))] }

/**
 * The chart rule's idea, for any palette: the colour farthest from all of these, for normal and red–green colour-blind eyes
 * at once. For print, only among the colours the press can make (`wall`).
 */
function apart(pal: Pal, gamut: Gamut, wall?: ChromaWall): Newcomer {
  const seen = pal.colors.map(eyes)
  let best: Oklch = { l: 0.6, c: 0, h: 0 }, far = -1
  for (const v of [42, 55, 68, 80]) for (let h = 0; h < 360; h += 5) {
    const full = at(v, h, 0.85, gamut, undefined, 0.24), lch = wall ? { ...full, c: Math.min(full.c, wall(full.l, full.h)) } : full, e = eyes(lch)
    const d = Math.min(...seen.map((s) => Math.min(...s.map((lab, k) => deltaEOK(lab, e[k]!))))) * (h > 70 && h < 138 && v < 60 ? 0.75 : 1)
    if (d > far) { far = d; best = lch }
  }
  const sorted = [...pal.shares].sort((a, b) => a - b)
  return { index: pal.colors.length, lch: best, share: sorted[Math.floor(sorted.length / 2)] ?? 0 }
}

/** One colour more. The others keep their exact colours and make a little room for it. */
export function oneMore(pal: Pal, gamut: Gamut = 'srgb', how: Adding = 'between', wall?: ChromaWall): Pal {
  if (pal.colors.length >= MAX_COUNT || !pal.colors.length) return pal
  const n = how === 'apart' ? apart(pal, gamut, wall) : between(pal, gamut)
  const colors = [...pal.colors], shares = [...pal.shares]
  colors.splice(n.index, 0, n.lch)
  shares.splice(n.index, 0, Math.max(n.share, 0.02))
  return { colors, shares: normalShares(shares) }
}

/**
 * One colour fewer: of the two closest colours, the one with less room goes and the other takes its room. A locked
 * colour never goes; if every pair is locked, the palette comes back as it was.
 */
export function oneFewer(pal: Pal, locked: readonly boolean[] = []): Pal {
  const cs = pal.colors, sh = pal.shares
  if (cs.length <= MIN_COUNT) return pal
  const labs = cs.map(oklchToOklab)
  let bi = -1, bj = -1, bd = Infinity
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    if (locked[i] && locked[j]) continue
    const d = deltaEOK(labs[i]!, labs[j]!)
    if (d < bd) { bd = d; bi = i; bj = j }
  }
  if (bi < 0) return pal
  const keep = locked[bi] ? bi : locked[bj] ? bj : (sh[bi] ?? 0) >= (sh[bj] ?? 0) ? bi : bj
  const drop = keep === bi ? bj : bi
  return { colors: cs.filter((_, k) => k !== drop), shares: sh.map((s, k) => (k === keep ? s + (sh[drop] ?? 0) : s)).filter((_, k) => k !== drop) }
}

/** Exactly n colours, or as near as the locked ones allow: one at a time, up or down. */
export function toCount(pal: Pal, n: number, gamut: Gamut = 'srgb', locked: readonly boolean[] = [], how: Adding = 'between', wall?: ChromaWall): Pal {
  const want = Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(n)))
  let p = pal, lock = [...locked]
  while (p.colors.length > want) {
    const next = oneFewer(p, lock)
    if (next === p) break
    const kept = new Set(next.colors)
    lock = lock.filter((_, i) => kept.has(p.colors[i]!))
    p = next
  }
  while (p.colors.length && p.colors.length < want) p = oneMore(p, gamut, how, wall)
  return p
}

/** Whether two palettes differ only in how many colours they have: every colour of the shorter one is in the longer one. */
export function sameButCount(a: readonly Oklch[], b: readonly Oklch[]): boolean {
  if (a.length === b.length || !a.length || !b.length) return false
  const [few, many] = (a.length < b.length ? [a, b] : [b, a]).map((l) => l.map(oklchToOklab)) as [Oklab[], Oklab[]]
  return few.every((x) => many.some((y) => deltaEOK(x, y) < 0.01))
}

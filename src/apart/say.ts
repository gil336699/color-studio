// The line under the picture at each stop: what to see, read from the picture itself. Never a judgement: it says how much
// and how far apart, not whether that is good.
import type { PictureColour, Pixels } from './pixels'
import type { StopId } from './stops'

/** 39 %, 8.4 %, 0.6 %; never "0 %" for a colour that is there, nor "100 %" when there is another. */
export const percent = (x: number): string => (x < 0.00095 ? 'under 0.1 %' : x < 0.0995 ? `${(x * 100).toFixed(1).replace(/\.0$/, '')} %` : x < 1 && x >= 0.995 ? 'over 99 %' : `${Math.round(x * 100)} %`)

/** A hue is worth comparing when the eye can see it: not in greys, and not in colours so dark that they look black. */
const hued = (c: PictureColour): boolean => c.lch.c >= 0.035 && c.value >= 20
/** "The most vivid" only when it leads by this much chroma. */
const LEAD = 0.015
const hueGap = (a: PictureColour, b: PictureColour) => Math.abs(((a.lch.h - b.lch.h + 540) % 360) - 180)

export interface Pairs { readonly near: readonly [number, number] | null; readonly far: readonly [number, number] | null; /** Degrees between the two of `far`. */ readonly gap: number }
/** The two colours most alike, and the two with the most opposite hues. */
export function pairsOf(cs: readonly PictureColour[]): Pairs {
  let near: [number, number] | null = null, far: [number, number] | null = null, d = Infinity, gap = -1
  cs.forEach((a, i) => cs.forEach((b, j) => {
    if (j <= i) return
    const e = Math.hypot(a.lab[0] - b.lab[0], a.lab[1] - b.lab[1], a.lab[2] - b.lab[2])
    if (e < d) { d = e; near = [i, j] }
    if (hued(a) && hued(b) && hueGap(a, b) > gap) { gap = hueGap(a, b); far = [i, j] }
  }))
  return { near, far, gap: Math.max(0, gap) }
}

export interface Line { readonly head: string; readonly rest: string }
export function lineOf(id: StopId, p: Pixels, pairs: Pairs = pairsOf(p.colours)): Line {
  const cs = p.colours, first = cs[0]
  if (!first) return { head: '', rest: '' }
  const big = cs.reduce((a, b) => (b.share > a.share ? b : a), first), small = cs.reduce((a, b) => (b.share < a.share ? b : a), first), loud = cs.reduce((a, b) => (b.lch.c > a.lch.c ? b : a), first)
  const values = p.members.flatMap((m) => [p.value[m[0] ?? 0] ?? 0, p.value[m[m.length - 1] ?? 0] ?? 0]), hi = Math.round(Math.max(...values)), lo = Math.round(Math.min(...values))
  // Two colours that share the first place: naming one of them the biggest would be chance.
  const next = Math.max(0, ...cs.filter((c) => c !== big).map((c) => c.share)), even = big.share - next < 0.01
  const second = Math.max(0, ...cs.filter((c) => c !== loud).map((c) => c.lch.c)), leads = loud.lch.c - second >= LEAD && loud.value >= 20
  switch (id) {
    case 'picture': return p.n === 1 ? { head: '1 dot.', rest: 'It is the only pixel of this picture.' } : { head: `${p.n.toLocaleString('en')} dots.`, rest: 'Each is a real pixel of the picture, and all of them stay to the end.' }
    case 'sort': return hi - lo < 3 ? { head: 'All one value.', rest: 'There is no light and dark to sort here.' } : { head: 'Light rises, dark sinks.', rest: `Each column sorts its own pixels. Value runs from ${hi} to ${lo}.` }
    case 'tidy': return cs.length < 2 ? { head: 'One colour.', rest: `${big.name} fills the picture.` } : { head: 'The same dots, tidied.', rest: even ? 'The widest bands are about equal.' : `${big.name} is the widest band.` }
    case 'measure': {
      if (cs.length < 2) return { head: `${big.name} is all of it.`, rest: 'One column, one colour.' }
      if (even) return { head: 'The tallest are about equal.', rest: `Each takes about ${percent(big.share)}.` }
      const other = loud !== big && leads ? `${loud.name}, the most vivid, takes ${percent(loud.share)}.` : small !== big ? `${small.name} takes only ${percent(small.share)}.` : ''
      return { head: `${big.name} takes ${percent(big.share)}.`, rest: other }
    }
    case 'relate': {
      const name = (i: number) => cs[i]?.name ?? ''
      if (!pairs.far) return { head: 'Close dots are alike.', rest: cs.some(hued) ? 'Only one of these colours has a clear hue.' : 'These colours are pale, grey or very dark, so their hues are weak.' }
      const [a, b] = pairs.far, deg = Math.round(pairs.gap)
      return { head: 'Close dots are alike.', rest: deg <= 45 ? `Its main hues are neighbours, within ${Math.max(1, deg)}° of each other.` : `${name(a)} and ${name(b)} are the furthest apart in hue: ${deg}° on this ring${deg >= 150 ? ', nearly opposite' : ''}.` }
    }
  }
}

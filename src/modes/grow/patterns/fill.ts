// Area maths for the vector area pictures (flow lines and pebbles): the ground keeps its share as what the figures
// leave, so the stroke width and the pebble cover are solved from it, and coverage is counted from the shapes.
// Pure: no DOM, so it runs in the tests.

/** A stroke with round caps covers length × width + π w² / 4. */
export const strokeArea = (len: number, width: number): number => len * width + (Math.PI * width * width) / 4

/**
 * Flow lines: the stroke width that covers `cover` of the picture (what the ground leaves). Before the strokes are
 * all in (`guess`), a width from the spacing; after, the exact root of n·π/4·w² + total·w = area·cover.
 */
export function flowWidth(o: { cover: number; sep: number; total: number; count: number; area: number; guess: boolean }): number {
  let w: number
  if (o.guess || o.count <= 0) w = (o.cover * o.sep) / 0.92
  else {
    const A = o.area * o.cover, n = o.count
    w = (-o.total + Math.sqrt(o.total * o.total + Math.PI * n * A)) / ((Math.PI * n) / 2)
  }
  return Math.max(0.8, Math.min(o.sep * 1.15, w))
}

/** What each colour covers: the figures' areas (fractions of the picture) with the ground taking the rest. */
function withGround(got: number[], ground: number): number[] {
  const ink = got.reduce((a, b) => a + b, 0)
  got[ground] = (got[ground] ?? 0) + Math.max(0, 1 - ink)
  const t = got.reduce((a, b) => a + b, 0) || 1
  return got.map((v) => v / t)
}

/** Flow lines: the share of the picture each colour covers, strokes by colour and the ground in what's left. */
export function strokeCoverage(lines: readonly { len: number; colour: number }[], width: number, area: number, n: number, ground: number): number[] {
  const got = new Array<number>(n).fill(0)
  for (const l of lines) got[l.colour] = (got[l.colour] ?? 0) + strokeArea(l.len, width) / area
  return withGround(got, ground)
}

/** Pebbles: the share of the picture each colour covers, discs by colour and the ground in the gaps. */
export function discCoverage(discs: readonly { r: number; colour: number }[], area: number, n: number, ground: number): number[] {
  const got = new Array<number>(n).fill(0)
  for (const p of discs) got[p.colour] = (got[p.colour] ?? 0) + (Math.PI * p.r * p.r) / area
  return withGround(got, ground)
}

/** The share of the picture the discs cover. */
export function discCover(radii: readonly number[], area: number): number {
  let a = 0
  for (const r of radii) a += Math.PI * r * r
  return a / area
}

/**
 * Pebbles, when the ground's share grew: which discs to lift (smallest first) so the rest cover at most `limit`.
 * Nothing is lifted unless the cover is more than half a percent over.
 */
export function discsToLift(radii: readonly number[], area: number, limit: number): number[] {
  let cover = discCover(radii, area)
  if (cover <= limit + 0.005) return []
  const bySize = radii.map((_, i) => i).sort((a, b) => (radii[a] ?? 0) - (radii[b] ?? 0))
  const out: number[] = []
  for (const i of bySize) {
    if (cover <= limit) break
    const r = radii[i] ?? 0
    cover -= (Math.PI * r * r) / area
    out.push(i)
  }
  return out
}

/**
 * Pebbles: may new ones drop? 'full' at the share (everything stops growing), 'wait' while growing pebbles will
 * likely fill the rest (counting each at 60 % of its largest size), 'drop' while the ground has more than its share.
 */
export function discRoom(discs: readonly { r: number; max: number; grow: boolean }[], area: number, limit: number): 'full' | 'wait' | 'drop' {
  let cover = 0
  for (const p of discs) cover += Math.PI * p.r * p.r
  cover /= area
  if (cover >= limit) return 'full'
  let projected = cover
  for (const p of discs) if (p.grow) projected += Math.max(0, Math.PI * ((p.max * 0.6) ** 2 - p.r * p.r)) / area
  return projected >= limit ? 'wait' : 'drop'
}

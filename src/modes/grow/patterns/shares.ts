// The share maths every Grow pattern uses: which colour is the ground, how the figures split what the ground leaves,
// which colour is furthest behind its share, how a sorted field is cut into runs by share, and how a position along
// a line maps to a colour. Pure: no DOM, no WebGL, so it runs in the tests.

/** The part of the paint the share maths reads. */
export interface ShareView {
  readonly n: number
  readonly shares: readonly number[]
  readonly ground: number
}

/**
 * The value ramp and the ground. `order` is palette indices from the ground end (lightest, or darkest with a dark
 * ground) to the far end; `ground` is the colour with the most room (ties: the one nearest the ground end).
 */
export function rampOrder(values: readonly number[], shares: readonly number[], darkGround: boolean): { order: number[]; ground: number } {
  const order = values.map((_, i) => i).sort((a, b) => (darkGround ? (values[a] ?? 0) - (values[b] ?? 0) : (values[b] ?? 0) - (values[a] ?? 0)))
  let ground = order[0] ?? 0, most = -1
  for (const i of order) if ((shares[i] ?? 0) > most + 1e-6) { most = shares[i] ?? 0; ground = i }
  return { order, ground }
}

/** Shares without the ground colour, renormalised: how the figures split what the ground leaves. */
export function figureShares(paint: ShareView): number[] {
  const s = paint.shares.map((v, i) => (i === paint.ground ? 0 : v))
  const t = s.reduce((a, b) => a + b, 0)
  return t > 0 ? s.map((v) => v / t) : s.map((_, i) => (i === paint.ground ? 0 : 1 / Math.max(1, paint.n - 1)))
}

/** The index furthest below its share, after adding `add` more of something. `have` and `add` share units. */
export function pickBehind(target: readonly number[], have: readonly number[], add: number): number {
  let total = add
  for (const h of have) total += h
  let best = 0, gap = -Infinity
  target.forEach((t, k) => {
    if (t <= 0) return
    const g = t * total - (have[k] ?? 0)
    if (g > gap) { gap = g; best = k }
  })
  return best
}

/**
 * Colours for a set of pieces (strokes by length, pebbles by area): biggest first, each to the colour furthest
 * behind its share. Returns each piece's colour, in the pieces' own order, and what each colour got.
 */
export function shareOut(sizes: readonly number[], target: readonly number[], n: number): { colour: number[]; have: number[] } {
  const have = new Array<number>(n).fill(0)
  const colour = new Array<number>(sizes.length).fill(0)
  const byBig = sizes.map((_, i) => i).sort((a, b) => (sizes[b] ?? 0) - (sizes[a] ?? 0))
  for (const i of byBig) {
    const size = sizes[i] ?? 0
    const c = pickBehind(target, have, size)
    colour[i] = c
    have[c] = (have[c] ?? 0) + size
  }
  return { colour, have }
}

/**
 * Cut a sorted list into runs whose sizes follow shares (in ramp order), keeping equal values together: a run that
 * would end inside a block of equal values moves to the nearer end of the block (never to an empty run). What the
 * block takes from one colour is taken from the colours after it in proportion, so every colour still shows.
 * Returns the index where each run ends (length = shares.length; the last is always the list's length).
 */
export function tieCuts(sorted: ArrayLike<number>, sharesInOrder: readonly number[]): number[] {
  const m = sorted.length
  const ends: number[] = []
  let pos = 0
  for (let k = 0; k < sharesInOrder.length; k++) {
    if (k === sharesInOrder.length - 1) { ends.push(m); break }
    let rest = 0
    for (let j = k; j < sharesInOrder.length; j++) rest += sharesInOrder[j] ?? 0
    const want = rest > 0 ? Math.round(((m - pos) * (sharesInOrder[k] ?? 0)) / rest) : 0
    let end = Math.min(m, pos + want)
    if (end > 0 && end < m && sorted[end - 1] === sorted[end]) {
      const v = sorted[end] as number
      let a = end; while (a > pos && sorted[a - 1] === v) a--
      let b = end; while (b < m && sorted[b] === v) b++
      end = a > pos && end - a <= b - end ? a : b
    }
    ends.push(end)
    pos = end
  }
  return ends
}

/** A position u (0 to 1) along the value ramp to the palette colour whose share covers it. */
export function rampBand(order: readonly number[], shares: readonly number[]): (u: number) => number {
  const cum: number[] = []
  let acc = 0
  for (const idx of order) { acc += shares[idx] ?? 0; cum.push(acc) }
  return (u) => {
    let k = 0
    while (k < cum.length - 1 && u >= (cum[k] as number) / (acc || 1)) k++
    return order[k] ?? 0
  }
}

/** A position along a loop (0 to 1) to a place on the ramp that runs there and back `cycles` times. */
export function thereAndBack(pos: number, cycles: number): number {
  const s = pos * cycles * 2
  const per = Math.floor(s), fr = s - per
  return per % 2 === 0 ? fr : 1 - fr
}

/** Totals per colour, as shares of their sum (all zero: null, nothing measured yet). */
export function asShares(totals: readonly number[]): number[] | null {
  const t = totals.reduce((a, b) => a + b, 0)
  return t > 0 ? totals.map((v) => v / t) : null
}

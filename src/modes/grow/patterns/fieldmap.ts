// How a continuous field (reaction–diffusion, slime trails) maps to palette colours by share. Pure maths for
// field.ts: a sorted sample of the field is cut at quantiles along the value ramp, so colour i covers share i of the
// picture; equal values stay together (a flat, empty ground can't be split), so what each colour really covers is
// counted afterwards. The colour table maps field values to runs, blending over the outer fifth of each run.

import { tieCuts } from './shares'

/** Share of each colour's run, at either end, that blends into its neighbour. */
export const BLEND = 0.2

export interface FieldCuts {
  /** Field values where each colour's run ends, in ramp order (n − 1 of them; Infinity: nothing after). */
  readonly cuts: number[]
  /** The smallest value in the sample. */
  readonly lo: number
  /** The colour table's top: a little past the last cut (everything above is the far end's colour anyway). */
  readonly hi: number
}

/** Cuts for a sorted sample of the field and the shares (palette order) along the ramp `order`. */
export function fieldCuts(sorted: ArrayLike<number>, order: readonly number[], shares: readonly number[]): FieldCuts {
  const m = sorted.length
  const lo = m ? (sorted[0] as number) : 0
  const inOrder = order.map((i) => shares[i] ?? 0)
  const ends = tieCuts(sorted, inOrder)
  const cuts = ends.slice(0, -1).map((e) => (e < m ? (sorted[e] as number) : Infinity))
  const last = cuts[cuts.length - 1]
  const p998 = m ? (sorted[Math.floor((m - 1) * 0.998)] as number) : 1
  const hi = Math.max(lo + 1e-6, last !== undefined && Number.isFinite(last) && last > lo ? lo + (last - lo) * 1.6 : p998)
  return { cuts, lo, hi }
}

/** Ease old cuts toward fresh ones (a = how far per read), so a growing pattern changes colour gently. */
export function easeCuts(old: readonly number[], fresh: readonly number[], a: number): number[] {
  if (old.length !== fresh.length) return [...fresh]
  return fresh.map((c, k) => {
    const o = old[k]
    return o !== undefined && Number.isFinite(o) && Number.isFinite(c) ? o + (c - o) * a : c
  })
}

/** The run (ramp position) a field value falls in. */
export function runAt(f: number, cuts: readonly number[]): number {
  let k = 0
  while (k < cuts.length && f >= (cuts[k] as number)) k++
  return k
}

/** What each colour really covers with these cuts: the sample counted run by run, as shares in palette order. */
export function countRuns(sorted: ArrayLike<number>, cuts: readonly number[], order: readonly number[], n: number): number[] {
  const m = sorted.length
  const count = new Array<number>(n).fill(0)
  let k = 0
  for (let i = 0; i < m; i++) {
    const v = sorted[i] as number
    while (k < cuts.length && v >= (cuts[k] as number)) k++
    const idx = order[Math.min(k, order.length - 1)] ?? 0
    count[idx] = (count[idx] ?? 0) + 1
  }
  return count.map((c) => c / Math.max(1, m))
}

/** The field value at colour-table entry j of `size`: the square root spends most entries on the low values. */
export const tableValue = (j: number, size: number, fmax: number): number => (j / (size - 1)) ** 2 * fmax

/**
 * The colour for field value f, as two ramp positions and a mix: colour = mix(ramp[a], ramp[b], t). Pure in the
 * middle of each run, blending over its outer fifths (half-and-half right at the cut). `steps`: flat, no blend.
 */
export function tableMix(f: number, cuts: readonly number[], fmin: number, fmax: number, n: number, steps: boolean): [number, number, number] {
  const k = Math.min(Math.max(0, n - 1), runAt(f, cuts))
  if (steps || n < 2) return [k, k, 0]
  const edge = (i: number) => (i < 0 ? fmin : i >= n - 1 ? fmax : Math.min(fmax, cuts[i] ?? fmax))
  const lo = edge(k - 1), hi = edge(k)
  const t = hi > lo ? Math.min(1, Math.max(0, (f - lo) / (hi - lo))) : 0.5
  if (t < BLEND && k > 0) return [k - 1, k, 0.5 + t / (2 * BLEND)]
  if (t > 1 - BLEND && k < n - 1) return [k, k + 1, (t - (1 - BLEND)) / (2 * BLEND)]
  return [k, k, 0]
}

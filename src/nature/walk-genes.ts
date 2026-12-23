// The genes along the walk: between two animals, each gene eases from one to the other in the middle of the gap, as the
// chemistry does (blendAt). Plates can't blend (two animals' plates are different diagrams), so the plates on the coat
// belong to one animal and fade out before the halfway point, where the next animal's plates can take over unseen.
import { hexOklab } from './coat-path'
import type { Genome } from './genome'
import type { Oklab } from '../engine'

export interface WalkGenes {
  readonly angle: number | null
  readonly angleW: number
  readonly follow: number
  readonly net: number
  readonly vary: number
  readonly breaks: number
  readonly tint: number
  readonly fine: number
  readonly shiftAngle: number
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** How much of a plated animal's plates show at place s on the walk (all of them near its stop, none from halfway). */
export function plateWeight(s: number, owner: number): number {
  return 1 - smooth(0.25, 0.5, Math.abs(s - owner))
}

/** The genes at a point between animals A and B (f from blendAt), with `plated`'s plate genes at weight `pw`. */
export function walkGenes(A: Genome, B: Genome, f: number, plated: Genome | null, pw: number): WalkGenes {
  const wa = A.angle !== null ? 1 - f : 0, wb = B.angle !== null ? f : 0
  let angle: number | null = null
  if (wa && wb) {
    // Doubled angles: a direction and its opposite stretch alike.
    const x = wa * Math.cos(2 * A.angle!) + wb * Math.cos(2 * B.angle!), y = wa * Math.sin(2 * A.angle!) + wb * Math.sin(2 * B.angle!)
    angle = 0.5 * Math.atan2(y, x)
  } else if (wa) angle = A.angle
  else if (wb) angle = B.angle
  const p = plated && plated.plates ? pw : 0
  return {
    angle, angleW: wa + wb,
    follow: (plated?.follow ?? 0) * p, net: (plated?.net ?? 0) * p,
    // Plates bring their own size differences; without them each animal's own unevenness eases into the next's.
    vary: p > 0 ? (plated?.vary ?? 0) * p : (A.plates ? 0 : A.vary) * (1 - f) + (B.plates ? 0 : B.vary) * f,
    breaks: A.breaks * (1 - f) + B.breaks * f, tint: (plated?.tint ?? 0) * p,
    fine: A.fine + (B.fine - A.fine) * f,
    shiftAngle: f < 0.5 ? A.shiftAngle : B.shiftAngle,
  }
}

/**
 * The colour shift at a point between A and B, as a change to add to each colour (OKLab), or null when neither animal
 * has one. As a change, it rides on whatever colours the walk shows there.
 */
export function shiftDelta(A: Genome, B: Genome, f: number): Oklab[] | null {
  if (!A.colours2 && !B.colours2) return null
  if (A.colours.length !== B.colours.length) return null
  return A.colours.map((_, k) => {
    const a1 = hexOklab(A.colours[k]!), a2 = hexOklab(A.colours2?.[k] ?? A.colours[k]!)
    const b1 = hexOklab(B.colours[k]!), b2 = hexOklab(B.colours2?.[k] ?? B.colours[k]!)
    const d = (i: 0 | 1 | 2) => (a2[i] - a1[i]) * (1 - f) + (b2[i] - b1[i]) * f
    return [d(0), d(1), d(2)] as Oklab
  })
}

/** Whether plates are part of the coat at this place on the walk: stop i, the next stop j, blended by f (0 at i). */
export function platesShowing(gs: readonly { readonly plates: unknown }[], i: number, j: number, f: number): boolean {
  return (!!gs[i]?.plates && f < 1) || (!!gs[j]?.plates && f > 0)
}

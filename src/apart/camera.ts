// From a pixel's place to the screen. The shader (stage.ts) does the same sums; this one is for labels and for touch.
import type { V3 } from './stops'

/** How far away the eye is, in the stops' units. Far, so the flat stops stay flat and depth is gentle. */
export const EYE = 11
export interface View {
  /** Screen px for one unit. */
  readonly scale: number
  /** Where 0 lies on screen, in px. */
  readonly x: number
  readonly y: number
  /** The turn round the upright axis and the tilt toward the eye, in radians. */
  readonly rot: number
  readonly tilt: number
}
export interface Room { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** The largest scale at which a box fits in the free room. */
export const fit = (box: { w: number; h: number }, room: Room): number => Math.max(1, Math.min(room.w / box.w, room.h / box.h))

/** x and y in px, and depth toward the eye. `solid` 0 is a flat stop, which does not turn. */
export function project(p: V3 | readonly number[], v: View, solid: number): [number, number, number] {
  const r = v.rot * solid, k = v.tilt * solid, px = p[0] ?? 0, py = p[1] ?? 0, pz = p[2] ?? 0
  const x = Math.cos(r) * px - Math.sin(r) * pz, z0 = Math.sin(r) * px + Math.cos(r) * pz
  const y = Math.cos(k) * py - Math.sin(k) * z0, z = Math.sin(k) * py + Math.cos(k) * z0, q = EYE / (EYE - z)
  return [v.x + x * v.scale * q, v.y - y * v.scale * q, z]
}

/** Labels in one column, each at least `step` below the last, kept between `top` and `bottom`. Order in, order out. */
export function spread(ys: readonly number[], step: number, top: number, bottom: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => (ys[a] ?? 0) - (ys[b] ?? 0)), out = [...ys]
  let y = top - step
  for (const i of order) { y = Math.max(y + step, out[i] ?? 0); out[i] = y }
  let low = bottom + step
  for (const i of [...order].reverse()) { low = Math.min(low - step, out[i] ?? 0); out[i] = low }
  return out
}

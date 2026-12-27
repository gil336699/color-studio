// The solid as a globe and as a map. flat 0: colours stand round the grey pole. flat 1: the solid is unrolled, as a globe
// is into a world map, with the hue across, the height as before and the colourfulness toward you. In between it bends.
import { inside, rgbAt, type ModelId, type V3 } from './models'

/** Half the map's width is WIDE × π; a solid is about 2 high. */
export const WIDE = 0.85
/** The hue angle in the middle of the map: red and orange near the centre-left, blue at both edges. */
export const MID = (80 * Math.PI) / 180
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Where a point of the solid stands when it is unrolled by `flat`. At 0 it is the point itself. */
export function unroll([x, y, z]: V3, flat: number): V3 {
  if (flat <= 0) return [x, y, z]
  const r = Math.hypot(x, z), h = r > 1e-9 ? turn(Math.atan2(z, x) - MID) : 0
  // The whole turn from "round its pole" to "facing you" happens on the way, so the solid opens where you look.
  const k = Math.max(1e-4, 1 - flat), R = (flat * WIDE) / k, a = h * k
  const px = -(R + r) * Math.sin(a), pz = (R + r) * Math.cos(a) - R
  const t = Math.min(1, flat * 4), c = Math.cos(MID), s = Math.sin(MID)
  // At flat 0 the point must be where the model puts it: hue MID points along (cos MID, sin MID), not along z.
  const q = (1 - t) * (MID - Math.PI / 2), cq = Math.cos(q), sq = Math.sin(q)
  void c; void s
  return [px * cq - pz * sq, y, px * sq + pz * cq]
}
/** Back from the flat map to the solid; null beyond the map's side edges or behind the grey line. */
export function rollUp([x, y, z]: V3): V3 | null {
  const h = -x / WIDE
  if (Math.abs(h) > Math.PI || z < 0) return null
  return [Math.cos(h + MID) * z, y, Math.sin(h + MID) * z]
}
export const UNROLL_GLSL = /* glsl */ `
uniform float uUnroll;
vec3 unroll(vec3 p) {
  if (uUnroll <= 0.0) return p;
  float r = length(p.xz), h = r > 1e-9 ? atan(p.z, p.x) - ${MID.toFixed(6)} : 0.0;
  h = atan(sin(h), cos(h));
  float k = max(1e-4, 1.0 - uUnroll), R = uUnroll * ${WIDE.toFixed(4)} / k, a = h * k;
  float px = -(R + r) * sin(a), pz = (R + r) * cos(a) - R;
  float q = (1.0 - min(1.0, uUnroll * 4.0)) * ${(MID - Math.PI / 2).toFixed(6)};
  return vec3(px * cos(q) - pz * sin(q), p.y, px * sin(q) + pz * cos(q));
}`

/** The solid's outer wall as a grid of hue and height, cut at the map's edge: the map's paper. */
export function wallGrid(model: ModelId, NH = 240, NY = 100): { pos: Float32Array; rgb: Float32Array; index: Uint32Array } {
  const pos = new Float32Array((NH + 1) * (NY + 1) * 3), rgb = new Float32Array(pos.length), index = new Uint32Array(NH * NY * 6)
  for (let i = 0, o = 0; i <= NH; i++) {
    const h = MID - Math.PI + 1e-4 + ((2 * Math.PI - 2e-4) * i) / NH
    for (let j = 0; j <= NY; j++, o += 3) {
      const y = -0.9995 + (1.999 * j) / NY
      let lo = 0, hi = 1.4
      for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (inside(rgbAt(model, [Math.cos(h) * m, y, Math.sin(h) * m])) >= 0) lo = m; else hi = m }
      const p: V3 = [Math.cos(h) * lo, y, Math.sin(h) * lo], c = rgbAt(model, p)
      for (let a = 0; a < 3; a++) { pos[o + a] = p[a]!; rgb[o + a] = Math.min(1, Math.max(0, c[a]!)) }
    }
  }
  for (let i = 0, t = 0; i < NH; i++) for (let j = 0; j < NY; j++, t += 6) { const a = i * (NY + 1) + j, b = a + 1, c = a + NY + 1; index.set([a, c, b, b, c, c + 1], t) }
  return { pos, rgb, index }
}

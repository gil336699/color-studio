// The cloud's colours, and how many cells a fine grid makes. Plain maths, so the tests can run it without a screen.
import { rgbToOklab, type Rgb } from '../../engine'
import { linOfOklab, metricOf, type Metric } from './cells'

type V3 = [number, number, number]
/** Colours in OKLab packed like oranges in a box (face-centred): every one has its nearest neighbours at distance d. */
export function packed(d: number): V3[] {
  const s = d / Math.SQRT2, n = Math.ceil(1 / s), out: V3[] = []
  for (let i = 0; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
    if ((i + j + k) & 1) continue
    const p: V3 = [i * s, j * s, k * s]
    if (p[0] > 1.001 || Math.abs(p[1]) > 0.29 || Math.abs(p[2]) > 0.33) continue
    if (linOfOklab(p).every((v) => v >= -1e-7 && v <= 1.0001)) out.push(p)
  }
  return out
}
/** Distance between neighbours for about n colours: a packed box holds √2 / d³ per unit, and sRGB fills 0.054 of OKLab. */
export const spacingFor = (n: number): number => Math.cbrt((Math.SQRT2 * 0.0538) / n)

const VOLUME = new Map<Metric, number>()
/** The room all screen colours take in a measure (its own units), from many small boxes of the RGB cube. */
export function volumeOf(m: Metric): number {
  const got = VOLUME.get(m)
  if (got) return got
  const N = 40, e = 1 / N
  const at = (r: number, g: number, b: number) => metricOf(m, [r, g, b] as Rgb)
  let v = 0
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
    const r = i * e, g = j * e, b = k * e, o = at(r, g, b), x = at(r + e, g, b), y = at(r, g + e, b), z = at(r, g, b + e)
    const A = [x[0] - o[0], x[1] - o[1], x[2] - o[2]] as const, B = [y[0] - o[0], y[1] - o[1], y[2] - o[2]] as const, C = [z[0] - o[0], z[1] - o[1], z[2] - o[2]] as const
    v += Math.abs(A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]))
  }
  VOLUME.set(m, v)
  return v
}
/** The grid step that gives about n cells in a measure stretched along lightness. */
export const cellSize = (m: Metric, stretch: number, n: number): number => Math.cbrt((volumeOf(m) * stretch) / n)
export const labOf = (c: Rgb): V3 => { const l = rgbToOklab(c); return [l[0], l[1], l[2]] }

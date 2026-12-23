// Your picture in the palette's colours. The picture's own main colours are found once; each pixel belongs softly to the
// ones near it. Trading those main colours for the palette's (darkest for darkest, up to lightest for lightest) adds only
// the difference between the two, so grain, line and shading stay. A picture given its own colours back is unchanged.
import { oklabToLinear, linearToOklab, oklabToOklch, oklchToOklab, SPACES, toLinear, valueOf, type Oklab, type Oklch, type Rgb } from '../engine'

type V3 = [number, number, number]

export interface MainColours {
  /** The picture's main colours, dark to light. */
  centres: Oklab[]
  /** The room each takes, summing to 1. */
  shares: number[]
  /** How far a main colour's pull reaches (OKLab distance). */
  reach: number
}

const d2 = (a: Oklab, b: Oklab): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const Y_ROW = SPACES.srgb.toXyz[1]
/** Luminance of linear sRGB, 0 to 1. Its weights sum to 1, so a grey's luminance is its own level. */
export const lumOf = (c: V3): number => Y_ROW[0] * c[0] + Y_ROW[1] * c[1] + Y_ROW[2] * c[2]

/** Value (CIELAB L*), the order the palette is matched in: OKLab lightness ranks a vivid blue or yellow differently. */
const value = (c: Oklab): number => valueOf(oklabToOklch(c))

/** Two main colours closer than this are one colour. */
const SAME = 0.02
/** Colours are pooled in a grid this fine before they are grouped, so a big flat area costs no more than a small one. */
const CELL = 0.03

/**
 * The picture's main colours: up to k groups in OKLab. Seeds are spread by distance and room together (the biggest colour,
 * then whichever is farthest from those chosen, weighed by how much of it there is), so a small bright accent is found
 * and speckle is not. No random numbers: the same picture always gives the same colours.
 */
export function mainColoursOf(px: readonly Oklab[], k: number, rounds = 16): MainColours {
  const pool = new Map<string, { s: V3; n: number }>()
  for (const p of px) {
    const key = `${Math.round(p[0] / CELL)},${Math.round(p[1] / CELL)},${Math.round(p[2] / CELL)}`
    const at = pool.get(key)
    if (at) { at.s[0] += p[0]; at.s[1] += p[1]; at.s[2] += p[2]; at.n++ } else pool.set(key, { s: [p[0], p[1], p[2]], n: 1 })
  }
  const pts = [...pool.values()].map(({ s, n }) => ({ p: [s[0] / n, s[1] / n, s[2] / n] as Oklab, n })).sort((a, b) => b.n - a.n)
  const first = pts[0]
  if (!first || k < 1) return { centres: [], shares: [], reach: SAME }
  let cent: Oklab[] = [first.p]
  while (cent.length < k) {
    let best: Oklab | null = null, score = 0
    for (const { p, n } of pts) {
      const near = Math.min(...cent.map((c) => d2(p, c)))
      if (near < SAME * SAME) continue
      const s = near * Math.sqrt(n)
      if (s > score) { score = s; best = p }
    }
    if (!best) break
    cent.push(best)
  }
  let sizes = cent.map(() => 0)
  for (let r = 0; r < rounds; r++) {
    const sum = cent.map((): [number, number, number, number] => [0, 0, 0, 0])
    for (const { p, n } of pts) {
      let b = 0, bd = Infinity
      cent.forEach((c, j) => { const e = d2(p, c); if (e < bd) { bd = e; b = j } })
      const S = sum[b]
      if (S) { S[0] += p[0] * n; S[1] += p[1] * n; S[2] += p[2] * n; S[3] += n }
    }
    cent = cent.map((c, j) => { const S = sum[j]; return S && S[3] > 0 ? [S[0] / S[3], S[1] / S[3], S[2] / S[3]] : c })
    sizes = sum.map((S) => S[3])
  }
  const groups = cent.map((c, j) => ({ c, n: sizes[j] ?? 0 })).filter((g) => g.n > 0).sort((a, b) => value(a.c) - value(b.c))
  const centres = groups.map((g) => g.c)
  // The pull reaches about half way to the next main colour.
  const nearest = centres.map((c, i) => Math.sqrt(Math.min(...centres.filter((_, j) => j !== i).map((o) => d2(c, o)))))
  const reach = centres.length > 1 ? Math.max(SAME, (0.5 * nearest.reduce((a, b) => a + b, 0)) / nearest.length) : 1
  return { centres, shares: groups.map((g) => g.n / px.length), reach }
}

/**
 * The palette colour each main colour turns into: darkest to darkest and lightest to lightest, in value order between. A
 * picture with fewer main colours than the palette takes evenly spaced ones, ends included.
 */
export function targetsFor(centres: readonly Oklab[], palette: readonly Oklch[]): Oklab[] {
  const byValue = [...palette].sort((a, b) => valueOf(a) - valueOf(b)).map(oklchToOklab)
  const m = centres.length, n = byValue.length
  return centres.map((c, i) => byValue[m < 2 ? Math.floor((n - 1) / 2) : Math.round((i * (n - 1)) / (m - 1))] ?? c)
}

/** The nearest colour a screen shows with the same luminance: faded toward the grey of that luminance, no further than needed. */
export function fitAt(c: V3, y: number): V3 {
  const g = Math.min(1, Math.max(0, y))
  let s = 1
  for (const v of c) {
    if (v > 1) s = Math.min(s, (1 - g) / (v - g))
    else if (v < 0) s = Math.min(s, g / (g - v))
  }
  return [g + s * (c[0] - g), g + s * (c[1] - g), g + s * (c[2] - g)]
}

/** One pixel, as the shader does it (gl.ts). With `keep`, its light and dark stay: only hue and chroma change. */
export function recolourPixel(rgb: Rgb, main: MainColours, targets: readonly Oklab[], keep: boolean): V3 {
  const lin = toLinear(rgb) as V3
  const p = linearToOklab(lin)
  const near = Math.min(...main.centres.map((c) => d2(p, c)))
  let W = 0
  const move: V3 = [0, 0, 0]
  main.centres.forEach((c, i) => {
    const t = targets[i] ?? c
    const w = Math.exp((near - d2(p, c)) / (2 * main.reach * main.reach))
    W += w
    for (const k of [0, 1, 2] as const) move[k] += w * (t[k] - c[k])
  })
  const k = W > 0 ? 1 / W : 0
  const out = oklabToLinear([keep ? p[0] : p[0] + k * move[0], p[1] + k * move[1], p[2] + k * move[2]]) as V3
  if (!keep) return fitAt(out, lumOf(out))
  // Scaling light keeps its hue and purity and sets its luminance to the pixel's own, so the value is exactly the same.
  const y = lumOf(lin), now = lumOf(out)
  return now > 1e-6 ? fitAt([(out[0] * y) / now, (out[1] * y) / now, (out[2] * y) / now], y) : [y, y, y]
}

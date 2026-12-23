// Your picture in the palette's colours. The picture's own main colours are found once and paired with the palette's by
// value: darkest for darkest, up to lightest for lightest. Then each pixel gets two things:
//  - its hue and chroma move by the change of the main colours it is near, softly weighted, so grain and washes stay;
//  - its value moves along one rising curve through the pairs, so whatever was lighter stays lighter. "Keep light and
//    dark" is the same formula without the curve.
// A picture given its own colours back is unchanged.
//
// Two sets of main colours do this. The first has as many as the palette, and makes the pairs. The second is finer (always
// FINE): when a palette has few colours, or all blues, one pair would cover a teal leaf and an orange pot, and the
// difference between those two would survive as colours the palette does not have. Each fine colour goes to the palette
// colour of the main one it belongs to.
import { oklabToLinear, linearToOklab, oklabToOklch, oklchToOklab, rgbToOklab, SPACES, toLinear, valueOf, type Oklab, type Oklch, type Rgb } from '../engine'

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
  // The pull fades before the next main colour: at a main colour, about 3 % comes from its nearest neighbour.
  const nearest = centres.map((c, i) => Math.sqrt(Math.min(...centres.filter((_, j) => j !== i).map((o) => d2(c, o)))))
  const reach = centres.length > 1 ? Math.max(SAME, (0.38 * nearest.reduce((a, b) => a + b, 0)) / nearest.length) : 1
  return { centres, shares: groups.map((g) => g.n / px.length), reach }
}

/**
 * The palette colour each main colour turns into: darkest to darkest and lightest to lightest, in value order between. A
 * picture with fewer main colours than the palette takes evenly spaced ones, ends included.
 */
export function targetsFor(centres: readonly Oklab[], palette: readonly Oklch[]): Oklab[] {
  const byValue = [...palette].sort((a, b) => valueOf(a) - valueOf(b)).map(oklchToOklab)
  const m = centres.length, n = byValue.length
  // A drawing in one ink takes the nearer end: black ink becomes the darkest colour, white chalk the lightest.
  if (m === 1 && centres[0]) return [byValue[value(centres[0]) > 50 ? n - 1 : 0] ?? centres[0]]
  return centres.map((c, i) => byValue[Math.round((i * (n - 1)) / (m - 1))] ?? c)
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/**
 * A palette from the picture: as many main colours as it really has, up to `most`. Asked for too many, a line drawing
 * answers with the greys along its edges; so the count comes down until every colour takes at least `least` of the
 * picture. The result is exactly what the picture is matched by at that count, so it then wears its own colours.
 */
export function takeColours(px: readonly Oklab[], most = 6, least = 0.005): MainColours {
  for (let k = most; k > 2; k--) { const m = mainColoursOf(px, k); if (m.shares.every((v) => v >= least)) return m }
  return mainColoursOf(px, 2)
}

/** The finer set's size: as many as the shader takes, and as the largest palette has. */
export const FINE = 12
/** Shading left where the palette has two colours of one value: a tenth or so of the picture's own, instead of none. */
const LEAST_SLOPE = 0.12

/** Everything the painter needs for one picture and one palette. */
export interface Match {
  readonly main: MainColours
  /** What each main colour turns into. */
  readonly targets: Oklab[]
  /** The value curve's points: the picture's values and the palette's, both rising (L*). */
  readonly from: number[]
  readonly to: number[]
  /** How steep the curve goes on beyond its ends: 1 keeps every difference, less draws the extremes in. */
  readonly beyond: number
}

/** Pair a picture with a palette. `own` has as many main colours as the palette (or fewer, when the picture has). */
export function matchTo(own: MainColours, fine: MainColours, palette: readonly Oklch[]): Match {
  const to = targetsFor(own.centres, palette)
  const n = own.centres.length
  // How far the palette is from the picture's own colours. At its own, every small difference stays.
  const far = own.centres.reduce((a, c, i) => a + Math.sqrt(d2(c, to[i] ?? c)), 0) / Math.max(1, n)
  const stay = 1 - smooth(0.02, 0.12, far)
  const targets = fine.centres.map((c): Oklab => {
    let j = 0
    own.centres.forEach((o, i) => { if (d2(c, o) < d2(c, own.centres[j] ?? o)) j = i })
    const o = own.centres[j] ?? c, t = to[j] ?? c
    return [t[0] + stay * (c[0] - o[0]), t[1] + stay * (c[1] - o[1]), t[2] + stay * (c[2] - o[2])]
  })
  const from = own.centres.map(value), want = to.map(value)
  const rise = [...want]
  for (let i = 1; i < n; i++) rise[i] = (rise[i - 1] ?? 0) + Math.max((want[i] ?? 0) - (want[i - 1] ?? 0), LEAST_SLOPE * ((from[i] ?? 0) - (from[i - 1] ?? 0)))
  const lift = (want.reduce((a, b) => a + b, 0) - rise.reduce((a, b) => a + b, 0)) / Math.max(1, n)
  return { main: fine, targets, from, to: rise.map((v) => v + lift), beyond: 0.35 + 0.65 * stay }
}

/** The value a spot of value v gets (gl.ts does the same). */
export function curveAt(v: number, { from, to, beyond }: Pick<Match, 'from' | 'to' | 'beyond'>): number {
  const n = from.length
  if (!n) return v
  const x0 = from[0] ?? 0, y0 = to[0] ?? 0, x1 = from[n - 1] ?? 0, y1 = to[n - 1] ?? 0
  let y = v <= x0 ? y0 + beyond * (v - x0) : y1 + beyond * (v - x1)
  for (let i = 1; i < n; i++) {
    const a = from[i - 1] ?? 0, b = from[i] ?? 0
    if (v > a && v <= b) y = (to[i - 1] ?? 0) + (((to[i] ?? 0) - (to[i - 1] ?? 0)) * (v - a)) / Math.max(1e-6, b - a)
  }
  return Math.min(100, Math.max(0, y))
}

/**
 * Pixels to find the main colours from: at most about `side` a side, picked, not averaged. A small smooth copy would blend
 * thin ink into the paper, and the darkest colour of a line drawing would come out grey. Clear pixels have no colour.
 */
export function samplePixels(d: Uint8ClampedArray, w: number, h: number, side = 256): Oklab[] {
  const step = Math.max(1, Math.max(w, h) / side), out: Oklab[] = []
  for (let r = 0; (r + 0.5) * step < h; r++) for (let q = 0; (q + 0.5) * step < w; q++) {
    // Rows and columns lean a little, so a ruled line cannot hide between them.
    const x = Math.min(w - 1, Math.floor((q + ((r * 0.618) % 1)) * step)), y = Math.min(h - 1, Math.floor((r + ((q * 0.618) % 1)) * step))
    const i = 4 * (y * w + x)
    if ((d[i + 3] ?? 0) >= 128) out.push(rgbToOklab([(d[i] ?? 0) / 255, (d[i + 1] ?? 0) / 255, (d[i + 2] ?? 0) / 255]))
  }
  return out
}

/** The size to draw a picture at. A vector drawing has no pixels of its own (browsers report anything from 0 to 300), so it is drawn large. */
export function drawSize(w: number, h: number, vector: boolean, side = 2000): { w: number; h: number } {
  const W = w || 1200, H = h || 900
  if (!vector) return { w: W, h: H }
  const s = side / Math.max(W, H)
  return { w: Math.max(1, Math.round(W * s)), h: Math.max(1, Math.round(H * s)) }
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

const EPS = 216 / 24389, KAPPA = 24389 / 27
const valueAt = (y: number): number => (y > EPS ? 116 * Math.cbrt(y) - 16 : KAPPA * y)
const lightAt = (v: number): number => (v > KAPPA * EPS ? ((v + 16) / 116) ** 3 : v / KAPPA)

/** One pixel, as the shader does it (gl.ts). With `keep`, its light and dark stay: only hue and chroma change. */
export function recolourPixel(rgb: Rgb, m: Match, keep: boolean): V3 {
  const { main, targets } = m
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
  const out = oklabToLinear([p[0] + k * move[0], p[1] + k * move[1], p[2] + k * move[2]]) as V3
  // Scaling light keeps its hue and purity and sets its luminance, so the value is exactly the one asked for.
  const own = lumOf(lin), y = keep ? own : lightAt(curveAt(valueAt(own), m)), now = lumOf(out)
  return now > 1e-6 ? fitAt([(out[0] * y) / now, (out[1] * y) / now, (out[2] * y) / now], y) : [y, y, y]
}

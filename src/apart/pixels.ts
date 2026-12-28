// A picture as a list of its pixels, for Take it apart. Each pixel keeps its own colour, its value, its hue and the colour
// group it belongs to. Nothing here moves or repaints them.
import { makeSwatch, oklabToOklch, renamed, rgbToOklab, valueOf, type Oklab, type Oklch } from '../engine'
import { takeColours } from '../picture/recolour'

export interface PictureColour {
  readonly lab: Oklab
  readonly lch: Oklch
  readonly hex: string
  readonly name: string
  /** CIELAB L*, 0 to 100. */
  readonly value: number
  readonly share: number
  readonly count: number
  /** A small colour the main ones would have hidden. */
  readonly accent: boolean
}
export interface Pixels {
  readonly n: number
  /** The grid the picture was read on, and where on it each pixel stands. Clear pixels are left out. */
  readonly w: number
  readonly h: number
  readonly at: Uint32Array
  readonly rgb: Uint8Array
  readonly lab: Float32Array
  readonly value: Float32Array
  readonly hue: Float32Array
  readonly group: Uint8Array
  /** The picture's colours, light to dark. */
  readonly colours: readonly PictureColour[]
  /** Each colour's pixels, light to dark. */
  readonly members: readonly Uint32Array[]
}

/** About this many pixels are taken: enough to look like the picture, few enough for a phone to move. */
export const PIXELS = 107_000
/** The grid for a picture of this size. A small picture gives every pixel it has. */
export function gridFor(w: number, h: number, most = PIXELS): { w: number; h: number } {
  const s = Math.max(1, Math.sqrt((w * h) / most))
  return { w: Math.max(1, Math.round(w / s)), h: Math.max(1, Math.round(h / s)) }
}

const d2 = (a: Oklab, b: Oklab): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const nearestTo = (p: Oklab, cs: readonly Oklab[]): number => { let b = 0, bd = Infinity; cs.forEach((c, j) => { const e = d2(p, c); if (e < bd) { bd = e; b = j } }); return b }

const CELL = 0.03
/** A pixel this far from every main colour, in hue and vividness, is not that colour (OKLab a and b). */
const APART = 0.035
/** Duller than this is a grey, never an accent. */
const VIVID = 0.06
/**
 * An accent's pixels lie this close together in hue and vividness, and this close in lightness: a lit and a shaded side are
 * one colour, a yellow and an orange dot are two. Scattered specks make none.
 */
const REACH = 0.045
const SHADE = 0.15
/** At most this many colours in all, so the columns stay wide enough to read. */
const MOST = 8
/**
 * The least room an accent takes: 0.3 % of the picture when it is only just another colour, and down to 0.05 % when it is
 * six times as far off. A red dot in a green picture is the first thing you see, however small.
 */
export const LEAST = 0.003
const FAR = 6

/**
 * Small vivid colours that averaging hides: the orange boats under a blue wave. Pixels far from every main colour are
 * looked at again, and where enough of them gather in one place, that place is a colour of its own. The most striking comes
 * first: its room times how far it is from every main colour.
 */
export function accentsOf(px: readonly Oklab[], main: readonly Oklab[], most = MOST - main.length, least = LEAST): Oklab[] {
  const pool = new Map<string, { s: [number, number, number]; n: number }>()
  for (const p of px) {
    const key = `${Math.round(p[0] / CELL)},${Math.round(p[1] / CELL)},${Math.round(p[2] / CELL)}`, at = pool.get(key)
    if (at) { at.s[0] += p[0]; at.s[1] += p[1]; at.s[2] += p[2]; at.n++ } else pool.set(key, { s: [p[0], p[1], p[2]], n: 1 })
  }
  const cells = [...pool.values()].map(({ s, n }) => ({ p: [s[0] / n, s[1] / n, s[2] / n] as Oklab, n })).filter(({ p }) => Math.hypot(p[1], p[2]) >= VIVID)
  const out: Oklab[] = []
  while (out.length < most) {
    const left = cells.filter(({ p }) => [...main, ...out].every((c) => Math.hypot(p[1] - c[1], p[2] - c[2]) > APART))
    let best: Oklab | null = null, strike = 0
    for (const { p } of left) {
      let n = 0
      const s = [0, 0, 0]
      for (const q of left) if (Math.abs(p[0] - q.p[0]) < SHADE && Math.hypot(p[1] - q.p[1], p[2] - q.p[2]) < REACH) { n += q.n; for (const k of [0, 1, 2] as const) s[k] = (s[k] ?? 0) + q.p[k] * q.n }
      const c: Oklab = [(s[0] ?? 0) / n, (s[1] ?? 0) / n, (s[2] ?? 0) / n], off = Math.min(...[...main, ...out].map((m) => Math.hypot(c[1] - m[1], c[2] - m[2]))) / APART, now = n * Math.min(FAR, off)
      if (now > strike) { strike = now; best = c }
    }
    if (!best || strike < least * px.length) break
    out.push(best)
  }
  return out
}

/** Read a grid of RGBA pixels. Null when there is nothing to see: every pixel is clear. */
export function readPixels(d: Uint8ClampedArray, w: number, h: number): Pixels | null {
  const seen: number[] = []
  for (let i = 0; i < w * h; i++) if ((d[i * 4 + 3] ?? 0) >= 128) seen.push(i)
  const n = seen.length
  if (!n) return null
  const at = Uint32Array.from(seen), rgb = new Uint8Array(n * 3), lab = new Float32Array(n * 3), value = new Float32Array(n), hue = new Float32Array(n), group = new Uint8Array(n)
  const px: Oklab[] = []
  seen.forEach((g, i) => {
    const c = [d[g * 4] ?? 0, d[g * 4 + 1] ?? 0, d[g * 4 + 2] ?? 0] as const
    const p = rgbToOklab([c[0] / 255, c[1] / 255, c[2] / 255]), l = oklabToOklch(p)
    px.push(p); rgb.set(c, i * 3); lab.set(p, i * 3); value[i] = valueOf(l); hue[i] = Number.isFinite(l.h) ? l.h : 0
  })
  const main = takeColours(px).centres, extra = accentsOf(px, main), cent = [...main, ...extra]
  const sum = cent.map(() => [0, 0, 0, 0] as [number, number, number, number]), own = px.map((p) => nearestTo(p, cent))
  own.forEach((g, i) => { const s = sum[g], p = px[i]; if (s && p) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++ } })
  // The colour shown for a group is the mean of the pixels that ended up in it. Light first, as in every palette here.
  const found = sum.map((s, g) => ({ g, count: s[3], accent: g >= main.length, lch: oklabToOklch([s[0] / s[3], s[1] / s[3], s[2] / s[3]]) })).filter((c) => c.count > 0).sort((a, b) => valueOf(b.lch) - valueOf(a.lch))
  const place = cent.map((_, g) => found.findIndex((c) => c.g === g))
  own.forEach((g, i) => { group[i] = place[g] ?? 0 })
  const swatches = renamed(found.map((c) => makeSwatch(c.lch)))
  const colours = found.map((c, i): PictureColour => {
    const s = swatches[i] ?? makeSwatch(c.lch)
    return { lch: s.lch, lab: [s.lch.l, s.lch.c * Math.cos(((s.lch.h || 0) * Math.PI) / 180), s.lch.c * Math.sin(((s.lch.h || 0) * Math.PI) / 180)], hex: s.hex, name: s.name, value: valueOf(s.lch), share: c.count / n, count: c.count, accent: c.accent }
  })
  const lists: number[][] = colours.map(() => [])
  group.forEach((g, i) => lists[g]?.push(i))
  const members = lists.map((l) => Uint32Array.from(l).sort((a, b) => (value[b] ?? 0) - (value[a] ?? 0) || a - b))
  return { n, w, h, at, rgb, lab, value, hue, group, colours, members }
}

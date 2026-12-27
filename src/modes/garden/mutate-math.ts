// Mutate: a palette is a golden-angle flower; around it bloom eight children, each changed by one simple rule (colour
// or room). Pure maths, no DOM: the rules, the florets, palette comparison and the photo's main colours.
import { area, clipHalfPlane, insetConvex, type Polygon, type Vec } from '../../lib/voronoi'
import {
  applyCurves, NO_CURVES, type CurveLaw,
  deltaEOK, GOLDEN_ANGLE, lightnessFor, normalShares, oklabToOklch, oklchToOklab, RATIO_PRESETS, valueOf, type Oklab, type Oklch,
} from '../../engine'
import type { CMax } from './split-math'

/** A palette with its composition: how much of the picture each colour gets. */
export interface Pal { readonly cols: readonly Oklch[]; readonly shares: readonly number[] }
export type Rand = () => number
/** Pull a colour inside the wall (and away from pure black and white). */
export type Fit = (p: Oklch) => Oklch
export interface Mutation {
  readonly id: string
  readonly label: string
  readonly apply: (p: Pal, r: Rand, fit: Fit) => Pal
  /** What studies found, with the grade used across Color Studio; room rules say they are traditions. */
  readonly note?: string
  /** A room rule: same colours, different shares. */
  readonly ratio?: boolean
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const wrap = (h: number) => ((h % 360) + 360) % 360
const lerpHue = (a: number, b: number, t: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * t

/** A colour with a usable hue (grey's missing hue becomes 0; its chroma is near 0, so nothing shows). */
export const saneHue = (p: Oklch): Oklch => (Number.isFinite(p.h) ? { ...p, h: wrap(p.h) } : { l: p.l, c: Math.max(0, p.c), h: 0 })

export const makeFit = (cMax: CMax): Fit => (p) => {
  const l = clamp(p.l, 0.08, 0.98), h = Number.isFinite(p.h) ? wrap(p.h) : 0
  return { l, h, c: Math.max(0, Math.min(p.c, cMax(l, h))) }
}

const meanL = (p: readonly Oklch[]) => p.reduce((s, c) => s + c.l, 0) / Math.max(1, p.length)
const circMean = (p: readonly Oklch[]) => {
  let x = 0, y = 0
  for (const c of p) { x += Math.cos((c.h * Math.PI) / 180) * (c.c + 0.01); y += Math.sin((c.h * Math.PI) / 180) * (c.c + 0.01) }
  return wrap((Math.atan2(y, x) * 180) / Math.PI)
}
const mix = (a: Oklch, b: Oklch, t = 0.5): Oklch => {
  const A = oklchToOklab(a), B = oklchToOklab(b)
  return oklabToOklch([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t])
}
/** Index of the most colourful colour: the palette's accent, and the seed Split takes. */
export const mostVivid = (p: readonly Oklch[]) => p.reduce((b, c, j) => (c.c > (p[b]?.c ?? 0) ? j : b), 0)
/** A colour rule that keeps each colour's share. */
const hue = (f: (p: readonly Oklch[], r: Rand, fit: Fit) => Oklch[]) => (p: Pal, r: Rand, fit: Fit): Pal => ({ cols: f(p.cols, r, fit), shares: [...p.shares] })

const LEAD = RATIO_PRESETS.find((x) => x.id === '603010')

// One simple rule each. Notes say what studies found, with the grade used across Color Studio. Room rules say plainly
// that they are designers' traditions: no lab study shows 60 · 30 · 10 or golden splits beat other uneven shares.
/** The colours with their values on a curve from light to dark. */
const curved = (p: readonly Oklch[], law: CurveLaw): Oklch[] => applyCurves(p, null, { ...NO_CURVES, value: { ...NO_CURVES.value, law } }).colors
export const MUTATIONS: readonly Mutation[] = [
  { id: 'wider', label: 'Wider values', apply: hue((p, _, fit) => { const m = meanL(p); return p.map((c) => fit({ ...c, l: m + (c.l - m) * 1.4 })) }), note: 'A wide light-to-dark range makes shapes read (grade A). In pair studies, harmony peaked at a clear but not extreme step.' },
  { id: 'closer', label: 'Closer values', apply: hue((p, _, fit) => { const m = meanL(p); return p.map((c) => fit({ ...c, l: m + (c.l - m) * 0.65 })) }), note: 'Close values make a soft, hazy palette; shapes read less clearly in grey.' },
  { id: 'calmer', label: 'More muted', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, c: c.c * 0.62 }))), note: 'Strong, far-apart hues pull predicted harmony down; more muted colours soften that (grade B).' },
  { id: 'bolder', label: 'Bolder', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, c: c.c * 1.45 + 0.02 }))) },
  { id: 'turn', label: 'Turn hues 40°', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, h: c.h + 40 }))) },
  { id: 'golden', label: 'Spread by the golden angle', apply: hue((p, _, fit) => { const h0 = p[0]?.h ?? 0; return p.map((c, i) => fit({ ...c, h: h0 + i * GOLDEN_ANGLE })) }), note: 'Golden-angle hues are easy to tell apart, good for charts. Lab studies rated far-apart hues less harmonious (grade B).' },
  { id: 'family', label: 'One hue family', apply: hue((p, _, fit) => { const h = circMean(p); return p.map((c, i) => fit({ ...c, h: h + (i - p.length / 2) * 6 })) }), note: 'Similar hues with a clear light–dark step were rated most harmonious in lab studies (grade B).' },
  { id: 'accent', label: 'One opposite accent', apply: hue((p, _, fit) => { const i = mostVivid(p), m = circMean(p); return p.map((c, j) => fit(j === i ? { ...c, h: m + 180, c: Math.max(c.c, 0.14) } : { ...c, h: lerpHue(c.h, m, 0.6) })) }), note: 'One different colour draws the eye because it is the only one (an accent).' },
  { id: 'warmer', label: 'Warmer', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, h: lerpHue(c.h, 60, 0.3) }))) },
  { id: 'cooler', label: 'Cooler', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, h: lerpHue(c.h, 245, 0.3) }))) },
  { id: 'lighter', label: 'Lighter overall', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, l: c.l + 0.07 }))) },
  { id: 'darker', label: 'Darker overall', apply: hue((p, _, fit) => p.map((c) => fit({ ...c, l: c.l - 0.07 }))) },
  {
    id: 'add', label: 'One more colour', apply: (p, r, fit) => {
      if (p.cols.length >= 8 || p.cols.length < 2) return p
      const i = Math.floor(r() * (p.cols.length - 1))
      const a = p.cols[i], b = p.cols[i + 1]
      if (!a || !b) return p
      const m = mix(a, b)
      const cols = [...p.cols]; cols.splice(i + 1, 0, fit({ ...m, h: m.h + 25, c: m.c + 0.03 }))
      // The newcomer takes the mean room of its two neighbours; everyone shrinks a little to make space.
      const shares = [...p.shares]; shares.splice(i + 1, 0, ((p.shares[i] ?? 0) + (p.shares[i + 1] ?? 0)) / 2)
      return { cols, shares: normalShares(shares) }
    },
  },
  {
    id: 'fewer', label: 'One colour fewer', apply: (p) => {
      if (p.cols.length <= 3) return p
      let best = 1, d = Infinity
      for (let i = 1; i < p.cols.length; i++) {
        const a = p.cols[i - 1], b = p.cols[i]
        if (!a || !b) continue
        const e = deltaEOK(oklchToOklab(a), oklchToOklab(b))
        if (e < d) { d = e; best = i }
      }
      // Its room goes to the neighbour it was closest to.
      const shares = p.shares.map((v, i) => (i === best - 1 ? v + (p.shares[best] ?? 0) : v)).filter((_, i) => i !== best)
      return { cols: p.cols.filter((_, i) => i !== best), shares }
    },
    note: 'On Adobe Kuler, themes with 2 or 3 hues were rated best (grade B, O’Donovan et al. 2011).',
  },
  { id: 'level', label: 'All the same value', apply: hue((p, _, fit) => { const v = p.reduce((s, c) => s + valueOf(c), 0) / Math.max(1, p.length); return p.map((c) => fit({ ...c, l: lightnessFor(c, v) })) }), note: 'Same value, different hues: in grayscale they all turn one grey, so only hue and chroma tell them apart.' },
  { id: 'water', label: 'Water-depth steps', apply: hue((p, _, fit) => curved(p, 'light').map(fit)), note: 'Each step keeps the same share of the light, as each metre of clear water does for one colour of light.' },
  { id: 'fib', label: 'Fibonacci steps', apply: hue((p, _, fit) => curved(p, 'fib').map(fit)), note: 'Value steps of 1, 1, 2, 3, 5: fine lights, bold darks. A pattern from nature, not a rule for beauty.' },
  { id: 'swap', label: 'A new colour', apply: hue((p, r, fit) => { const i = Math.floor(r() * p.length); return p.map((c, j) => (j === i ? fit({ ...c, h: c.h + 90 + r() * 180, c: Math.max(0.06, c.c) }) : c)) }) },
  // ---- Room: same colours, different shares ----
  {
    id: 'lead', label: 'One colour leads', ratio: true,
    apply: (p) => ({ cols: p.cols, shares: LEAD ? LEAD.make(p.cols) : [...p.shares] }),
    note: '60 · 30 · 10: the most muted colour leads, the most vivid is a small accent. A designers’ rule of thumb (tradition, not a lab finding).',
  },
  {
    id: 'bigaccent', label: 'Bigger accent', ratio: true,
    apply: (p) => {
      const i = mostVivid(p.cols)
      const a = Math.min(0.45, (p.shares[i] ?? 0) * 1.8 + 0.02)
      const rest = 1 - (p.shares[i] ?? 0)
      return { cols: p.cols, shares: p.shares.map((v, j) => (j === i ? a : rest > 0 ? (v / rest) * (1 - a) : (1 - a) / (p.shares.length - 1))) }
    },
    note: 'The most vivid colour gets more room. A small vivid area draws the eye; too much and it stops being an accent. Where that line is, is taste (tradition, not a lab finding).',
  },
  {
    id: 'even', label: 'Even out', ratio: true,
    apply: (p) => ({ cols: p.cols, shares: normalShares(p.shares.map((v) => (v + 1 / p.shares.length) / 2)) }),
    note: 'Shares move halfway to equal. Equal room often looks busy because nothing leads (tradition, not a lab finding).',
  },
]
export const mutationById = (id: string) => MUTATIONS.find((m) => m.id === id)

/** A small seeded generator (an LCG), so a child's random rule gives the same colours when the parent's room changes. */
export const seeded = (seed: number): Rand => { let x = seed >>> 0 || 1; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32 } }

// ---- Comparing palettes --------------------------------------------------------------------------------------------
const lab = (p: Oklch): Oklab => oklchToOklab(saneHue(p))
/** Same colours, to well under a just-noticeable difference (the app may round-trip colours through RGB). */
export const sameCols = (a: readonly Oklch[], b: readonly Oklch[]) => a.length === b.length && a.every((c, i) => { const d = b[i]; return !!d && deltaEOK(lab(c), lab(d)) < 0.01 })
export const sameShares = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.006)
export const samePal = (a: Pal, b: Pal) => sameCols(a.cols, b.cols) && sameShares(a.shares, b.shares)
/** A new palette rather than an edit: a different count, or some colour moved far (a shuffle, not a drag). */
export function bigChange(a: readonly Oklch[], b: readonly Oklch[]): boolean {
  if (a.length !== b.length) return true
  return a.some((c, i) => { const d = b[i]; return !d || deltaEOK(lab(c), lab(d)) > 0.08 })
}

export interface Child { p: Pal; m: Mutation; seed: number }

/** Eight children, each from a different rule, none the same as the parent. */
export function sprout(parent: Pal, rand: Rand, fit: Fit, count = 8): Child[] {
  const pool = [...MUTATIONS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const a = pool[i], b = pool[j]
    if (a && b) { pool[i] = b; pool[j] = a }
  }
  const out: Child[] = []
  for (const m of pool) {
    if (out.length >= count) break
    const seed = Math.floor(rand() * 2 ** 32)
    const p = m.apply(parent, seeded(seed), fit)
    if (!samePal(p, parent)) out.push({ p, m, seed })
  }
  return out
}
/** The parent changed a little (its room, or a colour being dragged): same rules, same random draws, new results. */
export const regrowChildren = (children: readonly Child[], parent: Pal, fit: Fit): Child[] =>
  children.map((ch) => ({ ...ch, p: ch.m.apply(parent, seeded(ch.seed), fit) }))

// ---- The flower: golden-angle florets ------------------------------------------------------------------------------
// Each seed owns a Voronoi cell: the part of the flower nearer to it than to any other seed. Golden-angle seeds make
// cells that tile the head like a sunflower's florets. Cells are built once (they don't depend on the colours), with
// Voronoi Studio's clip and inset; the inset leaves a real gap between florets, so no outlines are needed.
export const N_FLORETS = 233 // a Fibonacci number of seeds, so the spirals come out clean

export function floretSeeds(n = N_FLORETS): Vec[] {
  return Array.from({ length: n }, (_, i) => { const a = (i * GOLDEN_ANGLE * Math.PI) / 180, r = 0.94 * Math.sqrt((i + 0.5) / n); return [Math.cos(a) * r, Math.sin(a) * r] })
}
/** The florets of a unit flower, seed 0 at the centre, inset so a gap shows between them. */
export function floretCells(n = N_FLORETS, inset = 0.0065): Polygon[] {
  const pts = floretSeeds(n)
  const disc: Polygon = Array.from({ length: 96 }, (_, k) => { const a = (k / 96) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] })
  return pts.map((p, i) => {
    const others = pts.map((q, j) => ({ q, j, d: Math.hypot(q[0] - p[0], q[1] - p[1]) })).filter((o) => o.j !== i).sort((a, b) => a.d - b.d)
    let cell = disc
    for (const { q, d } of others) {
      const reach = Math.max(...cell.map((v) => Math.hypot(v[0] - p[0], v[1] - p[1])))
      if (d > 2 * reach) break
      const nx = p[0] - q[0], ny = p[1] - q[1]
      cell = clipHalfPlane(cell, nx, ny, nx * (p[0] + q[0]) / 2 + ny * (p[1] + q[1]) / 2)
    }
    return insetConvex(cell, inset)
  })
}
export const cellAreas = (cells: readonly Polygon[]): number[] => cells.map((c) => (c.length >= 3 ? area(c) : 0))

/** Florets per colour: round(share × n), by largest remainder so they add up to exactly n. */
export function florets(shares: readonly number[], n = N_FLORETS): number[] {
  const raw = normalShares(shares).map((v) => v * n)
  const out = raw.map(Math.floor)
  let left = n - out.reduce((a, b) => a + b, 0)
  for (const { i } of raw.map((v, i) => ({ i, f: v - Math.floor(v) })).sort((a, b) => b.f - a.f || a.i - b.i)) {
    if (left <= 0) break
    out[i] = (out[i] ?? 0) + 1
    left--
  }
  return out
}

/** Which colour (its index in the palette) each floret gets: colours in rings, darkest at the centre, sized by share. */
export function floretColours(p: Pal, n = N_FLORETS): number[] {
  const order = p.cols.map((c, i) => ({ i, v: valueOf(c) })).sort((a, z) => a.v - z.v || a.i - z.i)
  const counts = florets(order.map((o) => p.shares[o.i] ?? 0), n)
  const out: number[] = []
  order.forEach((o, k) => { for (let j = 0; j < (counts[k] ?? 0); j++) out.push(o.i) })
  return out
}

/** The share of the flower each colour really covers: florets differ in size (the rim ones are bigger). */
export function coverage(colourOf: readonly number[], areas: readonly number[], nCols: number): number[] {
  const got = new Array<number>(nCols).fill(0)
  colourOf.forEach((ci, j) => { got[ci] = (got[ci] ?? 0) + (areas[j] ?? 0) })
  return normalShares(got)
}

// ---- Planting from a photo -----------------------------------------------------------------------------------------
/** k-means in OKLab: the photo's main colours, light to dark, each with the room it takes (at least 2 %). */
export function mainColours(px: readonly Oklab[], fit: Fit, k = 5, iterations = 12): Pal {
  if (!px.length) return { cols: [], shares: [] }
  let cent: Oklab[] = Array.from({ length: k }, (_, j) => px[Math.floor(((j + 0.5) / k) * px.length)] ?? px[0] as Oklab)
  let sizes = new Array<number>(k).fill(0)
  for (let it = 0; it < iterations; it++) {
    const sum = cent.map(() => [0, 0, 0, 0])
    for (const p of px) {
      let b = 0, bd = Infinity
      cent.forEach((q, j) => { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (e < bd) { bd = e; b = j } })
      const S = sum[b]
      if (S) { S[0] = (S[0] ?? 0) + p[0]; S[1] = (S[1] ?? 0) + p[1]; S[2] = (S[2] ?? 0) + p[2]; S[3] = (S[3] ?? 0) + 1 }
    }
    cent = cent.map((q, j) => { const S = sum[j]; const c = S?.[3] ?? 0; return S && c ? [(S[0] ?? 0) / c, (S[1] ?? 0) / c, (S[2] ?? 0) / c] as Oklab : q })
    sizes = sum.map((S) => S[3] ?? 0)
  }
  const both = cent.map((q, j) => ({ c: fit(oklabToOklch(q)), n: sizes[j] ?? 0 })).filter((o) => o.n > 0).sort((a, b) => valueOf(b.c) - valueOf(a.c))
  return { cols: both.map((o) => o.c), shares: normalShares(both.map((o) => Math.max(0.02 * px.length, o.n))) }
}

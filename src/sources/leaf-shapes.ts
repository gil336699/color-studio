// Leaf outlines and veins for the five trees in Leaf, built from a few numbers per species: palmate leaves (maples,
// sweetgum) are lobes around a centre with teeth along the margin; birch is pinnate, a midrib with paired side veins;
// ginkgo is a notched fan of forking veins. Each leaf gets its own small differences (lobe depths, a bend, the teeth's
// phase), so no two are the same. Local units: the petiole joins at (0, 0) and the tip is near (1, 0). Plain TypeScript.

export type Pt = [number, number]
export interface Vein { pts: Pt[]; w0: number; w1: number }
export interface LeafForm { outline: Pt[]; veins: Vein[] }

interface Lobe { phi: number; a: number; w: number }
interface Palmate { kind: 'palmate'; c: number; r0: number; lobes: Lobe[]; point: number; teeth: number; tooth: number; teeth2?: number; tooth2?: number }
interface Pinnate { kind: 'pinnate'; width: number; pairs: number; teeth: number; tooth: number; teeth2: number; tooth2: number }
interface Fan { kind: 'fan'; spread: number; notch: number; veins: number }
type Form = Palmate | Pinnate | Fan

/** Each tree's leaf, from field guides: lobes (angle from the tip, length, width), teeth along the margin. */
export const FORMS: Record<string, Form> = {
  // Three main lobes, shallow sinuses, sharply double-toothed margin.
  'Red maple': { kind: 'palmate', c: 0.4, r0: 0.3, point: 1.1, lobes: [{ phi: 0, a: 0.52, w: 0.62 }, { phi: 0.98, a: 0.42, w: 0.55 }, { phi: 2.05, a: 0.1, w: 0.4 }], teeth: 48, tooth: 0.045, teeth2: 140, tooth2: 0.015 },
  // Five lobes with deep rounded sinuses and a few large teeth.
  'Sugar maple': { kind: 'palmate', c: 0.44, r0: 0.2, point: 1.0, lobes: [{ phi: 0, a: 0.56, w: 0.46 }, { phi: 1.02, a: 0.52, w: 0.44 }, { phi: 2.05, a: 0.28, w: 0.38 }], teeth: 22, tooth: 0.085 },
  // A five-pointed star, finely toothed.
  Sweetgum: { kind: 'palmate', c: 0.5, r0: 0.15, point: 0.8, lobes: [{ phi: 0, a: 0.6, w: 0.4 }, { phi: 1.2, a: 0.56, w: 0.39 }, { phi: 2.32, a: 0.44, w: 0.36 }], teeth: 120, tooth: 0.012 },
  // A fan with a notch in the middle and fine veins that fork (no midrib).
  Ginkgo: { kind: 'fan', spread: 1.12, notch: 0.2, veins: 30 },
  // Ovate to triangular, doubly toothed, with seven to nine pairs of straight side veins.
  Birch: { kind: 'pinnate', width: 0.36, pairs: 8, teeth: 13, tooth: 0.07, teeth2: 39, tooth2: 0.03 },
}

/** A sharp tooth: rises slowly, drops fast, pointing toward the tip. */
const tooth = (x: number) => { const f = x - Math.floor(x); return f < 0.8 ? f / 0.8 : (1 - f) / 0.2 }

export function leafForm(species: string, rand: () => number): LeafForm {
  const form = FORMS[species] ?? FORMS['Red maple']!
  const bend = (rand() - 0.5) * 0.12
  const out = form.kind === 'palmate' ? palmate(form, rand) : form.kind === 'pinnate' ? pinnate(form, rand) : fan(form, rand)
  // A slight bend along the midrib, so leaves drape instead of lying flat.
  const bendPt = (p: Pt): Pt => [p[0], p[1] + bend * p[0] * p[0]]
  return { outline: out.outline.map(bendPt), veins: out.veins.map((v) => ({ ...v, pts: v.pts.map(bendPt) })) }
}

function palmate(f: Palmate, rand: () => number): LeafForm {
  // Each lobe a little different on each side.
  const lobes = f.lobes.flatMap((l) => (l.phi === 0 ? [{ ...l, a: l.a * (0.94 + rand() * 0.1) }] : [{ ...l, a: l.a * (0.9 + rand() * 0.16) }, { ...l, phi: -l.phi, a: l.a * (0.9 + rand() * 0.16) }]))
  const ph = rand(), ph2 = rand()
  const shape = (t: number) => (Math.abs(t) >= 1 ? 0 : 1 - Math.pow(Math.abs(t), f.point))
  const radius = (th: number) => {
    // A smooth maximum of the lobes, so the sinuses between them are rounded, not cut.
    let sum = 0
    for (const l of lobes) { let d = th - l.phi; d = Math.atan2(Math.sin(d), Math.cos(d)); sum += Math.exp((l.a * shape(d / l.w)) / 0.035) }
    const m = Math.max(0, 0.035 * Math.log(sum / lobes.length))
    // The blade narrows into a notch where the petiole joins (θ = π), instead of a round base.
    const r = f.r0 * (0.3 + 0.7 * Math.cos(th / 2) ** 2) + m
    // Teeth only where the margin is out on a lobe, not in the sinuses or at the petiole.
    const on = Math.min(1, m / 0.12)
    const u = (th + Math.PI) / (2 * Math.PI)
    const teeth = f.tooth * tooth(u * f.teeth + ph) + (f.tooth2 ?? 0) * tooth(u * (f.teeth2 ?? 1) + ph2)
    return r * (1 + on * teeth * (th > 0 ? 1 : 1))
  }
  const N = 360
  const raw: Pt[] = []
  for (let i = 0; i < N; i++) { const th = -Math.PI + (i / N) * 2 * Math.PI; const r = radius(th); raw.push([f.c + r * Math.cos(th), r * Math.sin(th)]) }
  // The petiole joins at the base of the leaf (θ = π); move it to the origin and scale the tip to about 1.
  const base: Pt = [f.c - radius(Math.PI), 0]
  const tipU = f.c + radius(0) - base[0]
  const T = (p: Pt): Pt => [(p[0] - base[0]) / tipU, p[1] / tipU]
  const outline = raw.map(T)
  const centre: Pt = T([f.c, 0])
  const veins: Vein[] = []
  for (const l of lobes) {
    const tipR = radius(l.phi) * 0.93
    const end = T([f.c + tipR * Math.cos(l.phi), tipR * Math.sin(l.phi)])
    // Main veins start at the petiole and pass near the centre, curving slightly.
    const mid: Pt = [(centre[0] + end[0]) / 2 + (end[1] - centre[1]) * 0.03, (centre[1] + end[1]) / 2]
    const main = l.phi === 0 ? 1 : l.a / lobes[0]!.a
    veins.push({ pts: [[0, 0], [centre[0] * 0.55, centre[1]], mid, end], w0: 0.022 * main + 0.006, w1: 0.004 })
    // Side veins off each main vein, toward the margin.
    for (const t of [0.35, 0.55, 0.75]) {
      const p: Pt = [centre[0] + (end[0] - centre[0]) * t, centre[1] + (end[1] - centre[1]) * t]
      for (const side of [-1, 1]) {
        const dir = l.phi + side * 0.75
        const e = marginToward(p, dir, (q) => inside(q, f.c, radius, T))
        if (e) veins.push({ pts: [p, [p[0] + (e[0] - p[0]) * 0.5, p[1] + (e[1] - p[1]) * 0.5 + side * 0.004], [p[0] + (e[0] - p[0]) * 0.86, p[1] + (e[1] - p[1]) * 0.86]], w0: 0.007, w1: 0.002 })
      }
    }
  }
  return { outline, veins }
}

/** Is a local point inside a palmate outline? (Polar test around the centre, in the leaf's own units.) */
function inside(q: Pt, c: number, radius: (th: number) => number, T: (p: Pt) => Pt): boolean {
  // Undo T: T is a shift and a uniform scale, so find them from two points.
  const o = T([0, 0]), one = T([1, 0]), s = one[0] - o[0]
  const x = (q[0] - o[0]) / s - c, y = (q[1] - o[1]) / s
  return Math.hypot(x, y) < radius(Math.atan2(y, x))
}

/** March from p in direction dir (radians from the tip) until the margin. */
function marginToward(p: Pt, dir: number, isIn: (q: Pt) => boolean): Pt | null {
  const dx = Math.cos(dir), dy = Math.sin(dir)
  let last: Pt | null = null
  for (let s = 0.01; s < 0.8; s += 0.01) { const q: Pt = [p[0] + dx * s, p[1] + dy * s]; if (!isIn(q)) return last; last = q }
  return last
}

function pinnate(f: Pinnate, rand: () => number): LeafForm {
  const ph = [rand(), rand(), rand(), rand()]
  const half = (u: number, side: number) => {
    const w = f.width * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, u)), 0.7)), 0.85)
    const k = side > 0 ? 0 : 2
    const teeth = u > 0.08 ? f.tooth * tooth(u * f.teeth + ph[k]!) + f.tooth2 * tooth(u * f.teeth2 + ph[k + 1]!) : 0
    return w * (1 + teeth)
  }
  const N = 160, outline: Pt[] = []
  for (let i = 0; i <= N; i++) { const u = i / N; outline.push([u, -half(u, -1)]) }
  for (let i = N - 1; i > 0; i--) { const u = i / N; outline.push([u, half(u, 1)]) }
  const veins: Vein[] = [{ pts: [[0, 0], [0.5, 0], [0.97, 0]], w0: 0.024, w1: 0.004 }]
  for (let k = 0; k < f.pairs; k++) {
    const u = 0.1 + (k / f.pairs) * 0.78
    for (const side of [-1, 1]) {
      const ue = Math.min(0.97, u + 0.16), w = half(ue, side) * 0.88
      veins.push({ pts: [[u, 0], [u + 0.07, side * w * 0.5], [ue, side * w]], w0: 0.009, w1: 0.002 })
    }
  }
  return { outline, veins }
}

function fan(f: Fan, rand: () => number): LeafForm {
  const ph = rand() * 6
  const radius = (th: number) => 1 - f.notch * Math.exp(-((th / 0.06) ** 2)) + 0.022 * Math.sin(th * 21 + ph) + 0.012 * Math.sin(th * 47 + ph * 2)
  const outline: Pt[] = [[0, 0]]
  // The sides run out from the petiole as concave curves (narrow at the stalk, opening wide), then the wavy outer edge.
  const side = (sg: number) => Array.from({ length: 12 }, (_, i): Pt => { const t = (i + 1) / 13, th = sg * f.spread * t ** 0.2, r = t * radius(sg * f.spread); return [r * Math.cos(th), r * Math.sin(th)] })
  outline.push(...side(-1))
  const N = 140
  for (let i = 0; i <= N; i++) { const th = -f.spread + (i / N) * 2 * f.spread; const r = radius(th); outline.push([r * Math.cos(th), r * Math.sin(th)]) }
  outline.push(...side(1).reverse())
  const veins: Vein[] = []
  for (let i = 0; i < f.veins; i++) {
    const th = -f.spread * 0.97 + (i / (f.veins - 1)) * 2 * f.spread * 0.97
    // Ginkgo veins fork in pairs: each pair shares a stem from the petiole.
    const stem = th * 0.55
    const r = radius(th) * 0.95
    veins.push({ pts: [[0.02, 0], [0.3 * Math.cos(stem), 0.3 * Math.sin(stem)], [r * Math.cos(th), r * Math.sin(th)]], w0: 0.006, w1: 0.0025 })
  }
  return { outline, veins }
}

/** A vein as a filled, tapering ribbon (SVG strokes cannot taper), in screen units. */
export function ribbon(pts: Pt[], w0: number, w1: number): string {
  if (pts.length < 2) return ''
  const left: Pt[] = [], right: Pt[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]
    const l = Math.hypot(nx, ny) || 1
    nx /= l; ny /= l
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2
    left.push([pts[i]![0] + nx * w, pts[i]![1] + ny * w]); right.push([pts[i]![0] - nx * w, pts[i]![1] - ny * w])
  }
  const f = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`
  return `M${left.map(f).join('L')}L${right.reverse().map(f).join('L')}Z`
}

/** Point-in-polygon (even-odd), for checks. */
export function contains(poly: readonly Pt[], p: Pt): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c
  }
  return c
}

// A palette generator with real variety, built on what the colour-rules study (note 19) found in museum art and Wada:
// light first (a wide value ladder with clear steps), then hue (natural order: yellows high, blues low), then one small
// loud area (the most vivid colour takes the smallest share, the biggest share is quiet). Hue closeness and temperature
// are style, so they vary from shuffle to shuffle instead of being rules.
import { at, cMax, GOLDEN_ANGLE, makeSwatch, renamed, type Gamut, type Oklch, type Swatch } from '../engine'

export type Style = 'museum' | 'wada' | 'mother'

export interface Genome {
  readonly seed: number
  /** 3 to 6 colours by itself; any number when the person sets it. */
  readonly n: number
  /** Value (CIELAB L*) of the lightest and darkest rung. */
  readonly top: number
  readonly bottom: number
  /** Base hue, OKLCH degrees. */
  readonly hue: number
  /** How many hue families (1 to n). */
  readonly families: number
  /** How far apart the families sit: museum tight, Wada spread. */
  readonly style: Style
  /** Chroma of the quiet colours, as a share of the wall (0 to 1). */
  readonly quiet: number
  /** Chroma of the loud colour (0 to 1). */
  readonly loud: number
  /** Natural order (yellow high) or inverted (moody light). */
  readonly natural: boolean
}

export interface Palette {
  readonly genome: Genome
  readonly colors: readonly Swatch[]
  readonly shares: readonly number[]
  /** One plain sentence: the rule that made it. */
  readonly rule: string
}

/** Mulberry32: small, fast, and the same seed always gives the same numbers. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const norm = (h: number) => ((h % 360) + 360) % 360
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length] as T

/** Museum medians (paintings, note 19), scaled to 1: shares fall by about half. */
const MUSEUM_SHARES: Record<number, readonly number[]> = {
  2: [0.72, 0.28],
  3: [0.69, 0.24, 0.07],
  4: [0.6, 0.26, 0.11, 0.03],
  5: [0.51, 0.26, 0.14, 0.07, 0.02],
  6: [0.46, 0.25, 0.14, 0.08, 0.05, 0.02],
}

/**
 * Museum shares for any colours: the quietest colour takes the biggest share and the most vivid the smallest, the rest
 * in between by chroma (note 19). Past six colours each share is a little over half the one before.
 */
export function museumShares(colors: readonly Oklch[]): number[] {
  const n = colors.length
  if (!n) return []
  const base = MUSEUM_SHARES[n] ?? Array.from({ length: n }, (_, i) => 0.55 ** i)
  const order = colors.map((_, i) => i).sort((a, b) => colors[a]!.c - colors[b]!.c)
  const out = new Array<number>(n).fill(0)
  order.forEach((idx, rank) => { out[idx] = base[rank] ?? 0 })
  const t = out.reduce((a, b) => a + b, 0) || 1
  return out.map((v) => v / t)
}

/** A new genome inside the taste envelope: every draw obeys light-first, the rest is style. `count`: how many colours, if the person chose. */
export function randomGenome(seed: number, count?: number): Genome {
  const r = rng(seed)
  const own = pick(r, [3, 4, 4, 5, 5, 5, 6])
  const n = count ?? own
  const range = 42 + r() * 40 // at least 40 L* (Wada mean 39, museum 57-59)
  const top = 82 + r() * 15
  const style = pick(r, ['museum', 'museum', 'wada', 'mother'] as const)
  return {
    seed, n, top, bottom: Math.max(14, top - range), hue: r() * 360,
    families: Math.min(n, style === 'wada' ? pick(r, [3, 4, 5]) : style === 'mother' ? pick(r, [2, 3]) : pick(r, [1, 2, 2, 3])),
    style, quiet: 0.22 + r() * 0.4, loud: 0.7 + r() * 0.3, natural: r() > 0.15,
  }
}

/** b* in OKLab: how yellow (positive) or blue (negative) a hue is at full chroma. */
const yellowness = (h: number) => Math.sin((h * Math.PI) / 180)

/** Hue of each family. Museum: close and one temperature; Wada: golden-angle spread, warm with cool; mother: close plus one far. */
function familyHues(g: Genome, r: () => number): number[] {
  const k = g.families
  if (g.style === 'wada') return Array.from({ length: k }, (_, i) => norm(g.hue + i * GOLDEN_ANGLE + (r() - 0.5) * 12))
  if (g.style === 'mother') return Array.from({ length: k }, (_, i) => norm(g.hue + (i === k - 1 && k > 1 ? 180 : i * 28) + (r() - 0.5) * 10))
  return Array.from({ length: k }, (_, i) => norm(g.hue + (i - (k - 1) / 2) * 34 + (r() - 0.5) * 10))
}

/** Build the palette: value ladder, hues placed on it in natural order, chroma by area, falling shares. */
export function grow(g: Genome, gamut: Gamut = 'srgb'): Palette {
  const r = rng(g.seed ^ 0x9e3779b9)
  const n = g.n
  // 1. Light first: an even ladder from top to bottom.
  const values = Array.from({ length: n }, (_, i) => g.top + (g.bottom - g.top) * (i / (n - 1)))
  // 2. Hue: each rung gets a family; yellower families go to lighter rungs (natural order).
  const fams = familyHues(g, r)
  const perRung = values.map((_, i) => fams[i % fams.length] as number)
  perRung.sort((a, b) => (g.natural ? yellowness(b) - yellowness(a) : yellowness(a) - yellowness(b)))
  // 3. Area: shares fall by half; the biggest share is quiet, the smallest is loud.
  const shares = [...(MUSEUM_SHARES[n] ?? normal(Array.from({ length: n }, (_, i) => 0.55 ** i)))]
  // Which rung is the ground? Prints put it at a value end; paintings anywhere. Pick light or dark end, sometimes middle.
  const groundRung = pick(r, [0, 0, n - 1, Math.floor(n / 2)])
  const order = [groundRung, ...values.map((_, i) => i).filter((i) => i !== groundRung)]
  // The loud rung: the one whose hue holds the most chroma at its value, among the non-ground rungs.
  const rest = order.slice(1)
  const loudRung = rest.reduce((best, i) => (cMax(lFor(values[i]!), perRung[i]!, gamut) > cMax(lFor(values[best]!), perRung[best]!, gamut) ? i : best), rest[0]!)
  // Shares by rung: ground biggest, loud smallest, the rest in between in ladder order.
  const rungShare = new Array<number>(n).fill(0)
  rungShare[groundRung] = shares[0]!
  rungShare[loudRung] = shares[n - 1]!
  const middle = rest.filter((i) => i !== loudRung)
  middle.forEach((i, k) => { rungShare[i] = shares[k + 1]! })
  const lch: Oklch[] = values.map((v, i) => {
    const isLoud = i === loudRung
    const k = isLoud ? g.loud : g.quiet * (i === groundRung ? 0.75 : 1)
    return at(v, perRung[i]!, k, gamut)
  })
  // Mother colour: lean every quiet colour a little toward the ground's hue.
  if (g.style === 'mother') {
    const mh = perRung[groundRung]!
    for (let i = 0; i < n; i++) if (i !== loudRung) lch[i] = { ...lch[i]!, h: norm(lch[i]!.h + ((((mh - lch[i]!.h) % 360) + 540) % 360 - 180) * 0.25) }
  }
  const colors = renamed(lch.map((p) => makeSwatch(p, gamut)))
  return { genome: g, colors, shares: rungShare, rule: ruleSentence(g) }
}

const normal = (xs: readonly number[]) => { const t = xs.reduce((a, b) => a + b, 0) || 1; return xs.map((x) => x / t) }
const lFor = (v: number) => Math.cbrt((v + 16) / 116) * 0.86 // rough OKLab L for a value, only to rank chroma room

function ruleSentence(g: Genome): string {
  const steps = `${g.n} values from ${Math.round(g.top)} down to ${Math.round(g.bottom)}`
  const hue = g.style === 'wada' ? `${g.families} hue families spread by the golden angle (137.5°)` : g.style === 'mother' ? `close hues with one opposite, all leaning toward the ground` : g.families === 1 ? `one hue family` : `${g.families} close hue families`
  return `${steps}; ${hue}; the most vivid colour takes the smallest area.`
}

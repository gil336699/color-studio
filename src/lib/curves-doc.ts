// The curves on a palette, in files, links, the autosave and the shelf: the colours they started from and each curve's few
// numbers. They travel beside the palette, as the scene does, so versions that don't know them open the colours as usual.
import { cleanCurves, CURVE_CHANNELS, renamed, makeSwatch, type Curves, type Gamut, type Oklch, type Swatch } from '../engine'
import type { Palette, PaletteCurves } from '../state'

export interface CurvesDoc { readonly base: readonly (readonly [number, number, number | null])[]; readonly shares?: readonly number[]; readonly set: Partial<Curves>; /** The colours the curves made, as hex without #: they belong to these and no others. */ readonly made: string }
const r = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d

/** What a file stores, or undefined when the palette has no curves. Curves left as they were are not written. */
const madeOf = (colors: readonly Swatch[]) => colors.map((c) => c.hex.slice(1).toLowerCase()).join('-')
export function curvesOut(p: Pick<Palette, 'curves' | 'colors'>): CurvesDoc | undefined {
  const c = p.curves
  if (!c) return undefined
  const set = Object.fromEntries(CURVE_CHANNELS.filter((k) => c.set[k].law !== 'own').map((k) => [k, { ...c.set[k], amt: r(c.set[k].amt, 3), from: r(c.set[k].from, 3), to: r(c.set[k].to, 3), k: r(c.set[k].k, 3) }])) as Partial<Curves>
  return { base: c.base.map((s) => [r(s.lch.l, 6), r(s.lch.c, 6), Number.isFinite(s.lch.h) ? r(s.lch.h, 4) : null] as const), ...(c.shares ? { shares: c.shares.map((v) => r(v, 5)) } : {}), set, made: madeOf(p.colors) }
}
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/**
 * Curves from a file or link, for the palette that came with them. They are kept only if they were made for its colours:
 * a palette edited by hand after it was saved keeps its colours and loses the curves. (Working the colours out again would
 * not do as a check: a press holds less chroma than a screen, and which press it was is not in the file.)
 */
export function curvesIn(raw: unknown, colors: readonly Swatch[], gamut: Gamut): PaletteCurves | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as { base?: unknown; shares?: unknown; set?: unknown; made?: unknown }
  if (o.made !== madeOf(colors)) return null
  const set = cleanCurves(o.set)
  if (!set || !Array.isArray(o.base) || o.base.length !== colors.length) return null
  const base: Oklch[] = []
  for (const x of o.base as unknown[]) {
    if (!Array.isArray(x) || x.length !== 3 || !num(x[0], 0, 1) || !num(x[1], 0, 0.5) || !(x[2] === null || num(x[2], -1e4, 1e4))) return null
    base.push({ l: x[0], c: x[1], h: x[2] === null ? NaN : x[2] })
  }
  const sh = o.shares
  if (sh !== undefined && !(Array.isArray(sh) && sh.length === colors.length && sh.every((v) => num(v, 0, 1)) && (sh as number[]).some((v) => v > 0))) return null
  const shares = sh === undefined ? null : (sh as number[])
  return { set, base: renamed(base.map((p) => makeSwatch(p, gamut)), []), shares, ratio: null }
}
/** A link's text after #, with the curves added. */
export const withCurves = (hash: string, p: Pick<Palette, 'curves' | 'colors'>): string => { const c = curvesOut(p); return c ? `${hash}&cv=${encodeURIComponent(JSON.stringify(c))}` : hash }
const json = (t: string | null): unknown => { try { return t ? JSON.parse(t) : null } catch { return null } }
export const curvesFromHash = (hash: string): unknown => json(new URLSearchParams(hash.replace(/^#/, '')).get('cv'))
export const curvesFromText = (text: string): unknown => (text.trimStart().startsWith('{') ? (json(text) as { curves?: unknown } | null)?.curves ?? null : null)
/** The palette with the curves that came beside it, when they fit. */
export const giveCurves = (p: Palette, raw: unknown, gamut: Gamut): Palette => { const curves = curvesIn(raw, p.colors, gamut); return curves ? { ...p, curves } : p }

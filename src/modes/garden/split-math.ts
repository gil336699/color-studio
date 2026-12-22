// Split: grow a palette by halving. One seed colour splits into a yin / yang pair, every pair splits again: 1 → 2 → 4 → 8.
//   The idea comes from the Xici zhuan (易有太極，是生兩儀，兩儀生四象，四象生八卦); the colour science is in the three
//   axes: line 1 splits by value (CIELAB L*), line 2 by warmth (toward orange or blue), line 3 by chroma.
//   Lines are read from the bottom, as in a trigram; the bottom line is the first split and the most significant bit,
//   so with yang = 1 the Fu Xi order 乾兌離震巽坎艮坤 is 7, 6, 5, 4, 3, 2, 1, 0.
//   The sunburst is Shao Yong's Earlier Heaven (先天) circle: the yang half runs 乾兌離震 one way from the top, the yin
//   half 巽坎艮坤 the other way, so every ring is contiguous and each leaf sits opposite its complement (all lines flipped).
// Pure maths, no DOM: the view is split-view.ts.
import { lightnessFor, valueOf, type Oklch } from '../../engine'

/** The most chroma at an OKLab lightness and hue: the app's gamut wall (screen, or press in CMYK mode). */
export type CMax = (l: number, h: number) => number

export type Axis = 'value' | 'warmth' | 'chroma'
/** One split: which axis, how far apart yin and yang go, and how much room yin gets (yang gets the rest). */
export interface Level { axis: Axis; spread: number; yin: number }

/** Spread is stored 0..1 and read in each axis's own unit. */
export const AXIS_UNIT: Record<Axis, { max: number; show: (v: number) => string }> = {
  value: { max: 30, show: (v) => `±${Math.round(v)}` }, // CIELAB L*
  warmth: { max: 60, show: (v) => `±${Math.round(v)}°` }, // OKLCH hue degrees
  chroma: { max: 1, show: (v) => `${Math.round(v * 100)}%` }, // how far each side moves: muted toward grey, vivid toward the gamut wall
}
export const AXIS_NAME: Record<Axis, string> = { value: 'Value', warmth: 'Warmth', chroma: 'Chroma' }
export const AXIS_ENDS: Record<Axis, readonly [string, string]> = { value: ['dark', 'light'], warmth: ['cool', 'warm'], chroma: ['muted', 'vivid'] }
const WORDS: Record<Axis, readonly [string, string]> = { value: ['darker', 'lighter'], warmth: ['cooler', 'warmer'], chroma: ['muted', 'vivid'] }

/** Lines 1–3 split by value, warmth, chroma; lines 4–6 (a hexagram's upper trigram) do it again, gentler. */
export function defaultLevels(): Level[] {
  return [
    { axis: 'value', spread: 16 / 30, yin: 0.5 },
    { axis: 'warmth', spread: 24 / 60, yin: 0.5 },
    { axis: 'chroma', spread: 0.42, yin: 0.5 },
    { axis: 'value', spread: 7 / 30, yin: 0.5 },
    { axis: 'warmth', spread: 11 / 60, yin: 0.5 },
    { axis: 'chroma', spread: 0.2, yin: 0.5 },
  ]
}
export const MAX_DEPTH = 6
/** Room for yin in a golden split: 1/φ ≈ 0.618 to the dark, cool, muted side (a tradition, not a lab finding). */
export const GOLDEN_YIN = 2 / (1 + Math.sqrt(5))
export const spreadOf = (lv: Level) => lv.spread * AXIS_UNIT[lv.axis].max

const VMIN = 8, VMAX = 93
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const wrap = (h: number) => ((h % 360) + 360) % 360
/** Warm and cool ends as painters use them, in OKLCH hue: orange and blue. These are the same ends Garden's "Warmer"
 *  and "Cooler" rules use. (Ou et al. 2018 put the warmest hue a little redder, about OKLCH 28°.) */
export const POLES = { warm: 60, cool: 245 } as const
/** Where a hue sits between the cool and warm ends: 0 at blue, rising to orange, along the side of the circle it is on
 *  (through green and yellow, or through violet and red). Yang moves up this arc, yin down. */
export function warmArc(h: number): { u: number; len: number; at: (u: number) => number } {
  const hw = wrap(h)
  if (hw >= POLES.warm && hw <= POLES.cool) return { u: POLES.cool - hw, len: POLES.cool - POLES.warm, at: (u) => wrap(POLES.cool - u) }
  const hb = hw < POLES.warm ? hw + 360 : hw
  return { u: hb - POLES.cool, len: POLES.warm + 360 - POLES.cool, at: (u) => wrap(POLES.cool + u) }
}

/** A colour with a usable hue: grey (no hue) gets the warm pole, so a split always has somewhere to turn. */
export const sane = (p: Oklch): Oklch => (Number.isFinite(p.h) ? { ...p, h: wrap(p.h) } : { l: p.l, c: 0, h: POLES.warm })

/** Keep a colour at value V: set its lightness for V and pull its chroma inside the wall. */
function atValue(p: Oklch, V: number, cMax: CMax): Oklch {
  let q = { ...p }
  for (let i = 0; i < 3; i++) {
    const l = clamp(lightnessFor(q, V), 0.0005, 0.9995)
    q = { l, c: Math.max(0, Math.min(q.c, cMax(l, q.h))), h: q.h }
  }
  return q
}

/** Two numbers a gap apart around x; if one end leaves [lo, hi] the pair slides back in, so the gap holds. */
export function pair(x: number, d: number, lo: number, hi: number): [number, number] {
  let a = x - d, b = x + d
  if (a < lo) { b += lo - a; a = lo }
  if (b > hi) { a -= b - hi; b = hi }
  return [Math.max(lo, a), b]
}

/** Split one colour into [yin, yang] along one axis. Value stays put in warmth and chroma splits. */
export function splitColour(c0: Oklch, lv: Level, cMax: CMax): [Oklch, Oklch] {
  const p = sane(c0)
  const d = spreadOf(lv)
  const V = valueOf(p)
  if (lv.axis === 'value') {
    const [lo, hi] = pair(V, d, VMIN, VMAX)
    return [atValue(p, lo, cMax), atValue(p, hi, cMax)]
  }
  if (lv.axis === 'warmth') {
    // Turn the hue toward orange (yang) and toward blue (yin), each side of the parent. If one side runs past its
    // end, the pair slides back so the gap holds, as in value. Near grey a hue turn shows nothing, so there the pair
    // leans toward the two ends instead: warm grey and cool grey.
    const arc = warmArc(p.h)
    const [u0, u1] = pair(arc.u, d, 0, arc.len)
    let yin: Oklch = { ...p, h: arc.at(u0) }, yang: Oklch = { ...p, h: arc.at(u1) }
    const t = clamp((p.c - 0.012) / 0.04, 0, 1)
    if (t < 1) {
      const k = d * 0.0011
      const rad = Math.PI / 180
      const lean = (q: Oklch, h: number): Oklch => {
        const ax = q.c * Math.cos(q.h * rad) * t + (1 - t) * (p.c * Math.cos(p.h * rad) + k * Math.cos(h * rad))
        const bx = q.c * Math.sin(q.h * rad) * t + (1 - t) * (p.c * Math.sin(p.h * rad) + k * Math.sin(h * rad))
        return { l: q.l, c: Math.hypot(ax, bx), h: wrap(Math.atan2(bx, ax) / rad) }
      }
      yin = lean(yin, POLES.cool); yang = lean(yang, POLES.warm)
    }
    return [atValue(yin, V, cMax), atValue(yang, V, cMax)]
  }
  // Chroma, as a share of the most chroma the wall holds at this lightness and hue (so both stay inside). The muted
  // side moves part of the way to grey, the vivid side the same part of the way to the wall: a muted colour never
  // collapses to plain grey unless its parent was grey.
  const m = cMax(p.l, p.h) || 1e-6
  const rho = clamp(p.c / m, 0, 1)
  const lo = rho * (1 - d), hi = rho + (1 - rho) * d
  const at = (r: number): Oklch => {
    let q: Oklch = { ...p, c: r * m }
    for (let i = 0; i < 3; i++) { const l = clamp(lightnessFor(q, V), 0.0005, 0.9995); q = { l, c: r * cMax(l, q.h), h: q.h } }
    return q
  }
  return [at(lo), at(hi)]
}

export interface SplitNode {
  /** Path from the centre, bottom line first, yang = 1: the node's number in binary. */
  bits: number
  depth: number
  col: Oklch
  /** Room in the picture: the product of the ratios along the path. */
  share: number
  /** Angles in degrees, 0 = up, clockwise. */
  a0: number
  a1: number
}

/** Grow the tree: rings[0] is the seed (太極), rings[k] holds 2^k nodes, indexed by their bits. */
export function grow(seed: Oklch, levels: readonly Level[], depth: number, cMax: CMax): SplitNode[][] {
  const rings: SplitNode[][] = [[{ bits: 0, depth: 0, col: sane(seed), share: 1, a0: -180, a1: 180 }]]
  for (let k = 0; k < depth; k++) {
    const lv = levels[k]
    const prev = rings[k]
    if (!lv || !prev) break
    const next: SplitNode[] = new Array<SplitNode>(prev.length * 2)
    for (const n of prev) {
      const [yin, yang] = splitColour(n.col, lv, cMax)
      next[n.bits * 2] = { bits: n.bits * 2, depth: k + 1, col: yin, share: n.share * lv.yin, a0: 0, a1: 0 }
      next[n.bits * 2 + 1] = { bits: n.bits * 2 + 1, depth: k + 1, col: yang, share: n.share * (1 - lv.yin), a0: 0, a1: 0 }
    }
    rings.push(next)
  }
  placeAngles(rings, levels)
  return rings
}

/** Shao Yong's circle, sized by share: yang half counter-clockwise from the top, yin half clockwise from the top. */
export function placeAngles(rings: SplitNode[][], levels: readonly Level[]) {
  const r1 = rings[1]
  const yin = r1?.[0], yang = r1?.[1]
  if (!yin || !yang) return
  yang.a0 = -360 * yang.share; yang.a1 = 0
  yin.a0 = 0; yin.a1 = 360 * yin.share
  for (let k = 1; k < rings.length - 1; k++) {
    const r = levels[k]?.yin ?? 0.5
    const ring = rings[k], next = rings[k + 1]
    if (!ring || !next) break
    for (const n of ring) {
      const lo = next[n.bits * 2], hi = next[n.bits * 2 + 1]
      if (!lo || !hi) continue
      const span = n.a1 - n.a0
      const inYang = n.bits >> (k - 1) === 1
      // Clockwise, the yang half counts up (震離兌乾) and the yin half counts down (巽坎艮坤).
      if (inYang) { lo.a0 = n.a0; lo.a1 = n.a0 + span * r; hi.a0 = lo.a1; hi.a1 = n.a1 }
      else { hi.a0 = n.a0; hi.a1 = n.a0 + span * (1 - r); lo.a0 = hi.a1; lo.a1 = n.a1 }
    }
  }
}

/** Leaves in the Fu Xi order (乾 first): bits counting down from 2^depth − 1 to 0. */
export const fuXiOrder = (ring: readonly SplitNode[]): SplitNode[] => [...ring].sort((a, b) => b.bits - a.bits)

/** The outer ring as a palette: colours and shares in the Fu Xi order. */
export function leafPalette(rings: readonly SplitNode[][]): { leaves: SplitNode[]; cols: Oklch[]; shares: number[] } {
  const leaves = fuXiOrder(rings[rings.length - 1] ?? [])
  return { leaves, cols: leaves.map((n) => n.col), shares: leaves.map((n) => n.share) }
}

// ---- Names ---------------------------------------------------------------------------------------------------------
// Unicode trigram signs (U+2630–2637) checked against their Unicode names (HEAVEN, LAKE, FIRE, THUNDER, WIND, WATER,
// MOUNTAIN, EARTH). Index = bits with the bottom line first. Chinese in Taiwan's Ministry of Education standard forms.
export const TRIGRAMS: readonly { readonly sym: string; readonly name: string }[] = [
  { sym: '☷', name: '坤' }, { sym: '☶', name: '艮' }, { sym: '☵', name: '坎' }, { sym: '☴', name: '巽' },
  { sym: '☳', name: '震' }, { sym: '☲', name: '離' }, { sym: '☱', name: '兌' }, { sym: '☰', name: '乾' },
]
/** The four images, as Zhu Xi names them: 乾兌 grow from 太陽, 離震 from 少陰, 巽坎 from 少陽, 艮坤 from 太陰. */
export const FOUR_IMAGES = ['太陰', '少陽', '少陰', '太陽'] as const
export const TWO_FORMS = ['陰', '陽'] as const

/** The 64 hexagrams in King Wen order (Taiwan Ministry of Education standard forms: 恆 and 無妄). */
export const HEX_NAMES = [
  '乾', '坤', '屯', '蒙', '需', '訟', '師', '比', '小畜', '履', '泰', '否', '同人', '大有', '謙', '豫',
  '隨', '蠱', '臨', '觀', '噬嗑', '賁', '剝', '復', '無妄', '大畜', '頤', '大過', '坎', '離', '咸', '恆',
  '遯', '大壯', '晉', '明夷', '家人', '睽', '蹇', '解', '損', '益', '夬', '姤', '萃', '升', '困', '井',
  '革', '鼎', '震', '艮', '漸', '歸妹', '豐', '旅', '巽', '兌', '渙', '節', '中孚', '小過', '既濟', '未濟',
] as const
// King Wen number by [lower trigram][upper trigram], trigrams in the order 乾 震 坎 艮 坤 巽 離 兌.
const KW_ORDER = [7, 4, 2, 1, 0, 3, 5, 6]
const KW_TABLE = [
  [1, 34, 5, 26, 11, 9, 14, 43], [25, 51, 3, 27, 24, 42, 21, 17], [6, 40, 29, 4, 7, 59, 64, 47], [33, 62, 39, 52, 15, 53, 56, 31],
  [12, 16, 8, 23, 2, 20, 35, 45], [44, 32, 48, 18, 46, 57, 50, 28], [13, 55, 63, 22, 36, 37, 30, 49], [10, 54, 60, 41, 19, 61, 38, 58],
]
/** King Wen number of a hexagram from its 6 bits (bottom line first: lower trigram is the top three bits). */
export function kingWen(bits6: number): number {
  const lower = (bits6 >> 3) & 7, upper = bits6 & 7
  return KW_TABLE[KW_ORDER.indexOf(lower)]?.[KW_ORDER.indexOf(upper)] ?? 0
}
export const hexSign = (kw: number) => String.fromCodePoint(0x4dc0 + kw - 1)

/** The node's lines, bottom first, as yang (true) or yin. */
export const linesOf = (bits: number, depth: number): boolean[] => Array.from({ length: depth }, (_, i) => ((bits >> (depth - 1 - i)) & 1) === 1)

/** What each line did, in plain words: "lighter · cooler · vivid". */
export function lineWords(n: SplitNode, levels: readonly Level[]): string[] {
  return linesOf(n.bits, n.depth).map((yang, i) => {
    const lv = levels[i]
    if (!lv) return ''
    const w = WORDS[lv.axis][yang ? 1 : 0]
    return i < 3 ? w : lv.axis === 'chroma' ? `a bit more ${w}` : `a bit ${w}`
  })
}

/** Name of a node where the tradition has one: 陰陽, the four images, the eight trigrams, the 64 hexagrams. */
export function nodeName(n: SplitNode): { sign: string; name: string } | null {
  if (n.depth === 0) return { sign: '', name: '太極' }
  if (n.depth === 1) return { sign: n.bits ? '⚊' : '⚋', name: TWO_FORMS[n.bits] ?? '' }
  if (n.depth === 2) return { sign: '', name: FOUR_IMAGES[n.bits] ?? '' }
  if (n.depth === 3) { const t = TRIGRAMS[n.bits]; return t ? { sign: t.sym, name: t.name } : null }
  if (n.depth === 6) { const kw = kingWen(n.bits); return kw ? { sign: hexSign(kw), name: HEX_NAMES[kw - 1] ?? '' } : null }
  return null
}

/** Plain-text label for screen readers and status messages. */
export function labelOf(n: SplitNode, levels: readonly Level[]): string {
  const nm = nodeName(n)
  return `${nm ? `${nm.sign ? nm.sign + ' ' : ''}${nm.name}: ` : ''}${lineWords(n, levels).join(', ')}`
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString()
/** An annular sector (degrees, 0 = up, clockwise) whose straight sides sit g inside the radial lines a0 and a1. */
export function gapSector(r0: number, r1: number, a0: number, a1: number, g: number): string {
  const P = (r: number, a: number) => `${f2(r * Math.sin((a * Math.PI) / 180))} ${f2(-r * Math.cos((a * Math.PI) / 180))}`
  const ends = (r: number): [number, number] => {
    if (r <= 0) return [(a0 + a1) / 2, (a0 + a1) / 2]
    const da = (Math.asin(Math.min(1, g / r)) * 180) / Math.PI
    const b0 = a0 + da, b1 = a1 - da
    return b1 > b0 ? [b0, b1] : [(a0 + a1) / 2, (a0 + a1) / 2]
  }
  const [o0, o1] = ends(r1), [i0, i1] = ends(r0)
  const big = (x: number, y: number) => (y - x > 180 ? 1 : 0)
  if (o1 - o0 >= 359.99) {
    return `M${P(r1, 0)}A${f2(r1)} ${f2(r1)} 0 1 1 ${P(r1, 180)}A${f2(r1)} ${f2(r1)} 0 1 1 ${P(r1, 360)}Z` +
      (r0 > 0 ? `M${P(r0, 0)}A${f2(r0)} ${f2(r0)} 0 1 0 ${P(r0, 180)}A${f2(r0)} ${f2(r0)} 0 1 0 ${P(r0, 360)}Z` : '')
  }
  const inner = i1 > i0 ? `L${P(r0, i1)}A${f2(r0)} ${f2(r0)} 0 ${big(i0, i1)} 0 ${P(r0, i0)}` : `L${P(r0, i0)}`
  return `M${P(r1, o0)}A${f2(r1)} ${f2(r1)} 0 ${big(o0, o1)} 1 ${P(r1, o1)}${inner}Z`
}

/** The most colours the app's palette holds (state.ts MAX_COLORS). */
export const PALETTE_MAX = 12

/** More leaves than a palette holds: keep PALETTE_MAX spread evenly around the circle, shares rescaled to add to 1 as the app keeps them. */
export function fitLeaves<T>(p: { readonly cols: readonly T[]; readonly shares: readonly number[] }): { readonly cols: readonly T[]; readonly shares: readonly number[] } {
  const n = p.cols.length
  if (n <= PALETTE_MAX) return p
  const idx = Array.from({ length: PALETTE_MAX }, (_, k) => Math.floor((k * n) / PALETTE_MAX))
  const raw = idx.map((i) => p.shares[i] ?? 0)
  const sum = raw.reduce((a, v) => a + v, 0)
  return { cols: idx.map((i) => p.cols[i] as T), shares: raw.map((v) => (sum > 0 ? v / sum : 1 / PALETTE_MAX)) }
}

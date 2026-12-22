import { describe, expect, it } from 'vitest'
import { cMax, valueOf, type Oklch } from '../../engine'
import {
  FOUR_IMAGES, GOLDEN_YIN, HEX_NAMES, TRIGRAMS, defaultLevels, fuXiOrder, grow, hexSign, kingWen, leafPalette, linesOf, nodeName, pair,
  splitColour, warmArc, POLES, PALETTE_MAX, fitLeaves, type Level,
} from './split-math'

const wall = (l: number, h: number) => cMax(l, h, 'srgb')
const seed: Oklch = { l: 0.66, c: 0.12, h: 35 }
const evenLevels = (): Level[] => defaultLevels()
const goldenLevels = (): Level[] => defaultLevels().map((lv) => ({ ...lv, yin: GOLDEN_YIN }))
const nameOfBits = (bits: number) => TRIGRAMS[bits]?.name

describe('Fu Xi order and the trigrams', () => {
  it('reads the eight leaves as 乾兌離震巽坎艮坤', () => {
    const rings = grow(seed, evenLevels(), 3, wall)
    expect(fuXiOrder(rings[3] ?? []).map((n) => nameOfBits(n.bits)).join('')).toBe('乾兌離震巽坎艮坤')
  })
  it('gives each trigram its Unicode sign: U+2630 (heaven) to U+2637 (earth), in Fu Xi order', () => {
    for (let bits = 0; bits < 8; bits++) expect(TRIGRAMS[bits]?.sym).toBe(String.fromCodePoint(0x2630 + (7 - bits)))
  })
  it('reads lines from the bottom, yang = 1: 兌 is yang, yang, then a broken top line', () => {
    expect(linesOf(6, 3)).toEqual([true, true, false])
    expect(linesOf(1, 3)).toEqual([false, false, true]) // 艮: one yang line on top
    expect(nameOfBits(6)).toBe('兌')
    expect(nameOfBits(1)).toBe('艮')
  })
  it('grows each pair of trigrams from the four images as Zhu Xi names them', () => {
    const from = (t: string) => FOUR_IMAGES[TRIGRAMS.findIndex((x) => x.name === t) >> 1]
    expect([from('乾'), from('兌')]).toEqual(['太陽', '太陽'])
    expect([from('離'), from('震')]).toEqual(['少陰', '少陰'])
    expect([from('巽'), from('坎')]).toEqual(['少陽', '少陽'])
    expect([from('艮'), from('坤')]).toEqual(['太陰', '太陰'])
  })
})

describe('Shao Yong’s circle', () => {
  it('runs 巽坎艮坤 clockwise from the top and 乾兌離震 back from the top the other way', () => {
    const leaves = grow(seed, evenLevels(), 3, wall)[3] ?? []
    const clockwise = [...leaves].sort((a, b) => ((a.a0 + 360) % 360) - ((b.a0 + 360) % 360)).map((n) => nameOfBits(n.bits)).join('')
    expect(clockwise).toBe('巽坎艮坤震離兌乾')
  })
  it('sets every leaf straight across from its complement (all lines flipped)', () => {
    const leaves = grow(seed, evenLevels(), 3, wall)[3] ?? []
    for (const n of leaves) {
      const twin = leaves[7 ^ n.bits]
      if (!twin) throw new Error('no twin')
      const mid = (n.a0 + n.a1) / 2, tmid = (twin.a0 + twin.a1) / 2
      expect((((mid - tmid) % 360) + 360) % 360).toBeCloseTo(180, 6)
    }
  })
  it('sizes the sectors by share: the whole circle, no overlaps', () => {
    const leaves = grow(seed, goldenLevels(), 4, wall)[4] ?? []
    const sorted = [...leaves].sort((a, b) => a.a0 - b.a0)
    expect((sorted[sorted.length - 1]?.a1 ?? 0) - (sorted[0]?.a0 ?? 0)).toBeCloseTo(360, 6)
    sorted.forEach((n, i) => { expect(n.a1 - n.a0).toBeCloseTo(360 * n.share, 6); if (i) expect(n.a0).toBeCloseTo(sorted[i - 1]?.a1 ?? NaN, 6) })
  })
})

describe('leaf shares', () => {
  it('are all equal with Even room', () => {
    const { shares } = leafPalette(grow(seed, evenLevels(), 3, wall))
    for (const s of shares) expect(s).toBeCloseTo(1 / 8, 12)
  })
  it('multiply the room along the path: yin gets 1/φ at every split', () => {
    const { leaves, shares } = leafPalette(grow(seed, goldenLevels(), 3, wall))
    const g = GOLDEN_YIN
    expect(nameOfBits(leaves[0]?.bits ?? -1)).toBe('乾')
    expect(shares[0]).toBeCloseTo((1 - g) ** 3, 12) // 乾: three yang lines
    expect(shares[7]).toBeCloseTo(g ** 3, 12) // 坤: three yin lines
    expect(shares[1]).toBeCloseTo((1 - g) ** 2 * g, 12) // 兌: yin on top
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
  })
  it('add up to 1 for any room, at every depth', () => {
    const levels = defaultLevels().map((lv, i) => ({ ...lv, yin: 0.15 + 0.12 * i }))
    for (let d = 1; d <= 6; d++) {
      const { shares } = leafPalette(grow(seed, levels, d, wall))
      expect(shares.length).toBe(2 ** d)
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
    }
  })
})

describe('King Wen numbers', () => {
  // bits: lower trigram in the top three bits (lines 1–3), upper trigram in the low three (lines 4–6)
  const hex = (lower: string, upper: string) => (TRIGRAMS.findIndex((t) => t.name === lower) << 3) | TRIGRAMS.findIndex((t) => t.name === upper)
  it('numbers known hexagrams', () => {
    expect(kingWen(hex('乾', '乾'))).toBe(1)
    expect(kingWen(hex('坤', '坤'))).toBe(2)
    expect(kingWen(hex('震', '坎'))).toBe(3) // 屯: thunder below, water above
    expect(kingWen(hex('乾', '坤'))).toBe(11) // 泰
    expect(kingWen(hex('坤', '乾'))).toBe(12) // 否
    expect(kingWen(hex('乾', '兌'))).toBe(43) // 夬: five yang lines under one yin
    expect(kingWen(hex('離', '坎'))).toBe(63) // 既濟
    expect(kingWen(hex('坎', '離'))).toBe(64) // 未濟
  })
  it('numbers all 64 once each', () => {
    const all = Array.from({ length: 64 }, (_, b) => kingWen(b)).sort((a, b) => a - b)
    expect(all).toEqual(Array.from({ length: 64 }, (_, i) => i + 1))
  })
  it('names and signs a hexagram leaf, in Taiwan’s standard forms', () => {
    const n = { bits: hex('震', '乾'), depth: 6, col: seed, share: 1 / 64, a0: 0, a1: 0 }
    expect(nodeName(n)).toEqual({ sign: hexSign(25), name: '無妄' })
    expect(hexSign(1)).toBe('䷀')
    expect(HEX_NAMES[31]).toBe('恆')
  })
})

describe('splitting a colour', () => {
  it('splits value: yin darker, yang lighter, by the spread in L*', () => {
    const lv = evenLevels()[0] as Level
    const [yin, yang] = splitColour(seed, lv, wall)
    const V = valueOf(seed)
    expect(valueOf(yin)).toBeCloseTo(V - 16, 0)
    expect(valueOf(yang)).toBeCloseTo(V + 16, 0)
  })
  it('keeps the gap when one end would leave the range: the pair slides back', () => {
    expect(pair(90, 16, 8, 93)).toEqual([61, 93])
    expect(pair(10, 16, 8, 93)).toEqual([8, 40])
  })
  it('splits warmth: yang turns toward orange, yin toward blue, value held', () => {
    const lv = evenLevels()[1] as Level
    const p: Oklch = { l: 0.6, c: 0.12, h: 150 } // green: on the arc through yellow
    const [yin, yang] = splitColour(p, lv, wall)
    expect(warmArc(yang.h).u).toBeGreaterThan(warmArc(p.h).u)
    expect(warmArc(yin.h).u).toBeLessThan(warmArc(p.h).u)
    expect(valueOf(yin)).toBeCloseTo(valueOf(p), 0)
    expect(valueOf(yang)).toBeCloseTo(valueOf(p), 0)
  })
  it('leans grey toward a warm grey and a cool grey', () => {
    const [yin, yang] = splitColour({ l: 0.6, c: 0, h: NaN }, evenLevels()[1] as Level, wall)
    expect(yin.c).toBeGreaterThan(0.005)
    expect(yang.c).toBeGreaterThan(0.005)
    expect(Math.abs(yang.h - POLES.warm)).toBeLessThan(15)
    expect(Math.abs(yin.h - POLES.cool)).toBeLessThan(15)
  })
  it('splits chroma: muted moves toward grey, vivid toward the wall, both inside it', () => {
    const lv = evenLevels()[2] as Level
    const [yin, yang] = splitColour(seed, lv, wall)
    expect(yin.c).toBeLessThan(seed.c)
    expect(yang.c).toBeGreaterThan(seed.c)
    expect(yang.c).toBeLessThanOrEqual(wall(yang.l, yang.h) + 1e-9)
    // The muted side keeps rho·(1 − d) of the wall, not zero.
    expect(yin.c / wall(yin.l, yin.h)).toBeCloseTo((seed.c / wall(seed.l, seed.h)) * (1 - lv.spread), 2)
  })
  it('finds the warm–cool arc from blue (0) to orange (its length)', () => {
    expect(warmArc(POLES.cool).u).toBe(0)
    const a = warmArc(POLES.warm)
    expect(a.u).toBe(a.len)
    expect(a.at(a.u / 2)).toBeCloseTo((POLES.warm + POLES.cool) / 2, 9)
  })
})

describe('using the leaves as a palette', () => {
  it('64 leaves become 12 spread evenly round the circle, shares rescaled to add to 1', () => {
    const cols = Array.from({ length: 64 }, (_, i) => i)
    const shares = cols.map((i) => (i % 2 ? 1 : 3))
    const p = fitLeaves({ cols, shares })
    expect(p.cols.length).toBe(PALETTE_MAX)
    expect(p.cols).toEqual([0, 5, 10, 16, 21, 26, 32, 37, 42, 48, 53, 58])
    expect(p.shares.reduce((a, v) => a + v, 0)).toBeCloseTo(1, 9)
    expect(p.shares[0]! / p.shares[1]!).toBeCloseTo(3, 9)
  })
  it('8 leaves pass through unchanged', () => {
    const p = { cols: [1, 2, 3, 4, 5, 6, 7, 8], shares: [5, 9, 9, 15, 9, 15, 14, 24] }
    expect(fitLeaves(p)).toBe(p)
  })
})

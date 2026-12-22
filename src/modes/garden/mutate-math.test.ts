import { describe, expect, it } from 'vitest'
import { cMax, oklchToOklab, valueOf, type Oklab, type Oklch } from '../../engine'
import {
  N_FLORETS, bigChange, cellAreas, coverage, floretCells, floretColours, floretSeeds, florets, mainColours, makeFit, mutationById,
  regrowChildren, samePal, seeded, sprout, type Pal,
} from './mutate-math'

const fit = makeFit((l, h) => cMax(l, h, 'srgb'))
const pal: Pal = {
  cols: [{ l: 0.93, c: 0.03, h: 100 }, { l: 0.75, c: 0.08, h: 250 }, { l: 0.62, c: 0.14, h: 40 }, { l: 0.45, c: 0.06, h: 160 }, { l: 0.28, c: 0.05, h: 320 }],
  shares: [0.45, 0.25, 0.1, 0.1, 0.1],
}
const rule = (id: string) => { const m = mutationById(id); if (!m) throw new Error(id); return m }

describe('florets', () => {
  it('hand out exactly 233 florets, each colour within one of its share', () => {
    const shares = [0.4537, 0.2511, 0.1, 0.0952, 0.1]
    const n = florets(shares)
    expect(n.reduce((a, b) => a + b, 0)).toBe(N_FLORETS)
    n.forEach((k, i) => expect(Math.abs(k - (shares[i] ?? 0) * N_FLORETS)).toBeLessThan(1))
  })
  it('put the darkest colour at the centre and the lightest at the rim', () => {
    const ci = floretColours(pal)
    expect(ci.length).toBe(N_FLORETS)
    expect(ci[0]).toBe(4) // the darkest
    expect(ci[N_FLORETS - 1]).toBe(0) // the lightest
    const values = ci.map((i) => valueOf(pal.cols[i] as Oklch))
    for (let j = 1; j < values.length; j++) expect(values[j]).toBeGreaterThanOrEqual(values[j - 1] ?? 0)
  })
  it('builds one cell per seed, around its seed, inside the disc', () => {
    const cells = floretCells()
    const seeds = floretSeeds()
    expect(cells.length).toBe(N_FLORETS)
    cells.forEach((c, i) => {
      expect(c.length).toBeGreaterThanOrEqual(3)
      const cx = c.reduce((s, v) => s + v[0], 0) / c.length, cy = c.reduce((s, v) => s + v[1], 0) / c.length
      const sd = seeds[i] as [number, number]
      expect(Math.hypot(cx - sd[0], cy - sd[1])).toBeLessThan(0.09)
    })
    const total = cellAreas(cells).reduce((a, b) => a + b, 0)
    expect(total).toBeLessThan(Math.PI)
    expect(total).toBeGreaterThan(Math.PI * 0.7) // the gaps take about a fifth
  })
  it('reports the real coverage, which differs from the floret count at the rim', () => {
    const cells = floretCells()
    const got = coverage(floretColours(pal), cellAreas(cells), pal.cols.length)
    expect(got.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
    // The lightest colour sits at the rim, where florets are bigger: it covers more than its count of florets.
    expect((got[0] ?? 0) - (florets(pal.shares)[0] ?? 0) / N_FLORETS).toBeGreaterThan(0.04)
  })
})

describe('the rules', () => {
  it('colour rules keep every share', () => {
    for (const id of ['wider', 'calmer', 'turn', 'warmer', 'level']) expect(rule(id).apply(pal, seeded(1), fit).shares).toEqual(pal.shares)
  })
  it('“One colour fewer” gives its room to the neighbour it was closest to', () => {
    const p = rule('fewer').apply(pal, seeded(1), fit)
    expect(p.cols.length).toBe(4)
    expect(p.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
    expect([...p.shares].sort((a, b) => b - a)[0]).toBeGreaterThanOrEqual(0.45)
  })
  it('“One more colour” takes the mean room of its two neighbours', () => {
    const p = rule('add').apply(pal, () => 0, fit) // between colours 0 and 1
    expect(p.cols.length).toBe(6)
    expect(p.shares[1] ?? 0).toBeCloseTo(((0.45 + 0.25) / 2) / 1.35, 12)
  })
  it('“One colour leads” is 60 · 30 · 10 by dominance: the calmest leads, the most vivid is the accent', () => {
    const p = rule('lead').apply(pal, seeded(1), fit)
    expect(p.shares[0]).toBeCloseTo(0.6, 12) // chroma 0.03, the calmest
    expect(p.shares[2]).toBeCloseTo(0.1, 12) // chroma 0.14, the most vivid
  })
  it('keeps colours inside the wall', () => {
    const p = rule('bolder').apply(pal, seeded(1), fit)
    for (const c of p.cols) expect(c.c).toBeLessThanOrEqual(cMax(c.l, c.h, 'srgb') + 1e-9)
  })
})

describe('children', () => {
  it('sprouts eight children, each a different rule, none the same as the parent', () => {
    const ch = sprout(pal, seeded(7), fit)
    expect(ch.length).toBe(8)
    expect(new Set(ch.map((c) => c.m.id)).size).toBe(8)
    for (const c of ch) expect(samePal(c.p, pal)).toBe(false)
  })
  it('regrows the same rules with the same random draws when the parent’s room changes', () => {
    // 'swap' and 'add' draw random numbers; the others do not.
    const ch = [...sprout(pal, seeded(7), fit), ...['swap', 'add'].map((id) => ({ p: rule(id).apply(pal, seeded(42), fit), m: rule(id), seed: 42 }))]
    const again = regrowChildren(ch, pal, fit)
    again.forEach((c, i) => expect(samePal(c.p, ch[i]?.p ?? pal)).toBe(true))
    const reshared = regrowChildren(ch, { cols: pal.cols, shares: [0.2, 0.2, 0.2, 0.2, 0.2] }, fit)
    reshared.forEach((c, i) => { if (!c.m.ratio) expect(c.p.cols).toEqual(ch[i]?.p.cols) })
  })
  it('tells a new palette from an edit', () => {
    const nudged = pal.cols.map((c, i) => (i === 2 ? { ...c, l: c.l + 0.01 } : c))
    expect(bigChange(pal.cols, nudged)).toBe(false)
    expect(bigChange(pal.cols, pal.cols.slice(1))).toBe(true)
    expect(bigChange(pal.cols, pal.cols.map((c) => ({ ...c, h: c.h + 120 })))).toBe(true)
  })
})

describe('planting from a photo', () => {
  it('finds the main colours with the room each takes, light to dark', () => {
    const red = oklchToOklab({ l: 0.6, c: 0.2, h: 28 }), blue = oklchToOklab({ l: 0.4, c: 0.15, h: 260 })
    const px: Oklab[] = [...Array.from({ length: 70 }, () => red), ...Array.from({ length: 30 }, () => blue)]
    const p = mainColours(px, fit)
    expect(p.cols.length).toBe(2)
    expect(valueOf(p.cols[0] as Oklch)).toBeGreaterThan(valueOf(p.cols[1] as Oklch))
    expect(p.shares[0]).toBeCloseTo(0.7, 9)
    expect(p.shares[1]).toBeCloseTo(0.3, 9)
  })
})

// The 0.3 frame's pure parts: colours from a scene, named variations, rules and museum shares.
import { describe, expect, it } from 'vitest'
import { oklabToOklch, oklchToOklab, valueOf, type Oklch } from '../engine'
import { mainColours } from './extract'
import { didNothing, nothingLeft, offer, sameLook, vary, withValue, VAR, type VarId } from './variations'
import { makeByRule, RULES } from './rules'
import { museumShares } from './generator'
import type { Pal } from './types'

const lab = (l: number, a: number, b: number): [number, number, number] => [l, a, b]

describe('mainColours', () => {
  it('finds two colours with area shares', () => {
    const s = [
      ...Array.from({ length: 30 }, (_, i) => ({ lab: lab(0.8 + i * 1e-4, 0.05, 0.05), w: 1 })),
      ...Array.from({ length: 10 }, (_, i) => ({ lab: lab(0.3 + i * 1e-4, -0.05, -0.08), w: 1 })),
    ]
    const out = mainColours(s, 2).sort((a, b) => b.share - a.share)
    expect(out).toHaveLength(2)
    expect(out[0]!.share).toBeCloseTo(0.75, 3)
    expect(out[0]!.lab[0]).toBeCloseTo(0.80145, 4)
    expect(out[1]!.lab[0]).toBeCloseTo(0.30045, 4)
  })
  it('weights samples by their area', () => {
    const out = mainColours([{ lab: lab(0.9, 0, 0), w: 3 }, { lab: lab(0.2, 0, 0), w: 1 }], 2).sort((a, b) => b.share - a.share)
    expect(out[0]!.share).toBeCloseTo(0.75, 6)
    expect(out[0]!.lab[0]).toBeCloseTo(0.9, 6)
  })
  it('merges colours an eye would call the same', () => {
    const out = mainColours([{ lab: lab(0.5, 0, 0), w: 1 }, { lab: lab(0.51, 0, 0), w: 1 }, { lab: lab(0.9, 0, 0), w: 1 }, { lab: lab(0.1, 0, 0), w: 1 }], 4)
    expect(out).toHaveLength(3)
    expect(out.find((c) => Math.abs(c.lab[0] - 0.505) < 1e-6)?.share).toBeCloseTo(0.5, 6)
  })
  it('is deterministic and safe on empty or weightless input', () => {
    const s = Array.from({ length: 50 }, (_, i) => ({ lab: lab((i * 37) % 50 / 50, ((i * 13) % 7 - 3) / 40, ((i * 7) % 5 - 2) / 40), w: 1 + (i % 3) }))
    expect(mainColours(s, 5)).toEqual(mainColours(s, 5))
    expect(mainColours([], 3)).toEqual([])
    expect(mainColours([{ lab: lab(0.5, 0, 0), w: 0 }], 3)).toEqual([])
  })
})

const P: Pal = {
  colors: [
    { l: 0.93, c: 0.03, h: 80 }, { l: 0.75, c: 0.09, h: 60 }, { l: 0.6, c: 0.12, h: 30 }, { l: 0.45, c: 0.08, h: 250 }, { l: 0.25, c: 0.04, h: 270 },
  ],
  shares: [0.45, 0.25, 0.15, 0.1, 0.05],
}
const vals = (p: Pal) => p.colors.map(valueOf)

describe('variations', () => {
  it('Warmer, Cooler, Calmer, Bolder, One tint and One accent keep every value (their lesson says so)', () => {
    for (const id of ['warmer', 'cooler', 'calmer', 'bolder', 'tint', 'accent'] as VarId[]) {
      const v = vary(P, id)
      vals(v).forEach((x, i) => expect(Math.abs(x - vals(P)[i]!), `${id} colour ${i}`).toBeLessThan(0.05))
    }
  })
  it('Warmer turns hues toward orange, Cooler toward blue', () => {
    const d = (h: number, t: number) => Math.abs((((h - t) % 360) + 540) % 360 - 180)
    const w = vary(P, 'warmer'), c = vary(P, 'cooler')
    P.colors.forEach((p, i) => {
      expect(d(w.colors[i]!.h, 55)).toBeLessThanOrEqual(d(p.h, 55) + 1e-9)
      expect(d(c.colors[i]!.h, 245)).toBeLessThanOrEqual(d(p.h, 245) + 1e-9)
    })
    expect(d(w.colors[3]!.h, 55)).toBeLessThan(d(P.colors[3]!.h, 55) - 10)
  })
  it('Lighter raises every value, Deeper lowers every value, More contrast widens the range', () => {
    vals(vary(P, 'lighter')).forEach((x, i) => expect(x).toBeGreaterThan(vals(P)[i]!))
    vals(vary(P, 'deeper')).forEach((x, i) => expect(x).toBeLessThan(vals(P)[i]!))
    const r = (p: Pal) => Math.max(...vals(p)) - Math.min(...vals(p))
    expect(r(vary(P, 'contrast'))).toBeGreaterThan(r(P) + 5)
  })
  it('Calmer lowers chroma and Bolder raises it', () => {
    vary(P, 'calmer').colors.forEach((p, i) => expect(p.c).toBeLessThan(P.colors[i]!.c))
    expect(vary(P, 'bolder').colors.reduce((a, p) => a + p.c, 0)).toBeGreaterThan(P.colors.reduce((a, p) => a + p.c, 0))
  })
  it('Fewer colours merges the closest pair and keeps the shares whole', () => {
    const f = vary(P, 'fewer')
    expect(f.colors).toHaveLength(4)
    expect(f.shares).toHaveLength(4)
    expect(f.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
  })
  it('One accent makes the smallest colour the loudest', () => {
    const a = vary(P, 'accent')
    const maxC = Math.max(...a.colors.map((p) => p.c))
    expect(a.colors[4]!.c).toBe(maxC)
  })
  it('every variation keeps colours and shares the same length', () => {
    for (const id of Object.keys(VAR) as VarId[]) { const v = vary(P, id); expect(v.shares).toHaveLength(v.colors.length) }
  })
  it('offers six different variations, whatever the palette', () => {
    const pals: Pal[] = [P, { colors: [{ l: 0.9, c: 0.02, h: 90 }, { l: 0.85, c: 0.02, h: 100 }, { l: 0.8, c: 0.02, h: 110 }], shares: [0.5, 0.3, 0.2] }]
    for (let seed = 1; seed < 40; seed++) pals.push(makeByRule('natural', seed, 'srgb'))
    for (const p of pals) {
      const o = offer(p)
      expect(o).toHaveLength(6)
      expect(new Set(o).size).toBe(6)
    }
  })
  it('withValue lands on the asked value inside the gamut', () => {
    for (const v of [12, 35, 50, 72, 92]) {
      const c = withValue(v, 250, 0.3)
      expect(Math.abs(valueOf(c) - v)).toBeLessThan(0.05)
      const back = oklabToOklch(oklchToOklab(c))
      expect(back.c).toBeLessThanOrEqual(0.3)
    }
  })
})

describe('rules and museum shares', () => {
  it('every rule makes a palette whose shares match its colours and sum to 1', () => {
    for (const r of RULES) for (const seed of [1, 7, 42]) {
      const m = makeByRule(r.id, seed, 'srgb')
      expect(m.colors.length, r.id).toBeGreaterThan(1)
      expect(m.shares).toHaveLength(m.colors.length)
      expect(m.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
      expect(m.text.length).toBeGreaterThan(10)
    }
  })
  it('the same rule and seed always make the same palette', () => {
    for (const r of RULES) expect(makeByRule(r.id, 9, 'srgb')).toEqual(makeByRule(r.id, 9, 'srgb'))
  })
  it('gives the quietest colour the most room and the most vivid the least', () => {
    const cs: Oklch[] = [{ l: 0.5, c: 0.2, h: 30 }, { l: 0.5, c: 0.01, h: 30 }, { l: 0.5, c: 0.1, h: 30 }]
    const s = museumShares(cs)
    expect(s[1]).toBe(Math.max(...s))
    expect(s[0]).toBe(Math.min(...s))
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
    expect(museumShares([])).toEqual([])
  })
})

describe('a variation that cannot change anything', () => {
  const flat: Pal = { colors: [30, 100, 170, 250, 320].map((h) => withValue(60, h, 0.09)), shares: [0.2, 0.2, 0.2, 0.2, 0.2] }
  it('is not offered: colours of one value cannot be spread apart', () => {
    expect(offer(flat)).not.toContain('contrast')
    expect(offer(flat)).toHaveLength(6)
  })
  it('says why, in words that fit the palette', () => {
    expect(nothingLeft('contrast', flat)).toMatch(/same value/)
    expect(nothingLeft('contrast', { colors: [withValue(6, 30, 0.02), withValue(97, 30, 0.01)], shares: [0.5, 0.5] })).toMatch(/as far apart/)
    expect(nothingLeft('bolder', flat, [true, true, true, true, true])).toMatch(/locked/)
    expect(nothingLeft('warmer', { colors: [20, 50, 80].map((v) => withValue(v, 0, 0)), shares: [0.3, 0.3, 0.4] })).toMatch(/greys/)
    expect(nothingLeft('lighter', flat, [true, false, false, false, false])).toMatch(/locked ones stay/)
    expect(nothingLeft('fewer', flat, [true, true, true, true, false])).toMatch(/locked colours stay/)
  })
})

it('two versions of a palette look the same only when nobody could tell them apart', () => {
  const a = [withValue(60, 30, 0.1), withValue(40, 200, 0.08)]
  expect(sameLook(a, a.map((c) => ({ ...c, l: c.l + 0.003 })))).toBe(true)
  expect(sameLook(a, [a[0]!, withValue(45, 200, 0.08)])).toBe(false)
  expect(sameLook(a, a.slice(0, 1))).toBe(false)
})

it('knows when a variation did nothing, on screen and at the press', () => {
  const a = [withValue(60, 300, 0.1)]
  expect(didNothing('bolder', [withValue(62, 300, 0.1)], a, true)).toBe(true)
  expect(didNothing('lighter', [withValue(63, 300, 0.1)], a, true)).toBe(false)
  expect(didNothing('bolder', [withValue(60, 300, 0.12)], a, true)).toBe(false)
  // Three colours close in value: More contrast moves them by little, but it moves them.
  const near: Pal = { colors: [withValue(58, 95, 0.06), withValue(60, 165, 0.06), withValue(61, 315, 0.06)], shares: [0.3, 0.3, 0.4] }
  expect(didNothing('contrast', vary(near, 'contrast').colors, near.colors)).toBe(false)
  expect(didNothing('contrast', vary(near, 'contrast').colors, near.colors, true)).toBe(false)
})

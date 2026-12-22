import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../../engine'
import { asShares, figureShares, pickBehind, rampBand, rampOrder, shareOut, thereAndBack, tieCuts } from './shares'

const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0)

describe('rampOrder', () => {
  it('runs from the lightest with a light ground, from the darkest with a dark one', () => {
    const values = [40, 90, 20, 65]
    expect(rampOrder(values, [0.25, 0.25, 0.25, 0.25], false).order).toEqual([1, 3, 0, 2])
    expect(rampOrder(values, [0.25, 0.25, 0.25, 0.25], true).order).toEqual([2, 0, 3, 1])
  })
  it('makes the colour with the most room the ground, ties going to the ground end', () => {
    expect(rampOrder([40, 90, 20, 65], [0.1, 0.2, 0.6, 0.1], false).ground).toBe(2)
    // Equal shares: the lightest (light ground) or the darkest (dark ground) is the ground.
    expect(rampOrder([40, 90, 20, 65], [0.25, 0.25, 0.25, 0.25], false).ground).toBe(1)
    expect(rampOrder([40, 90, 20, 65], [0.25, 0.25, 0.25, 0.25], true).ground).toBe(2)
  })
})

describe('figureShares', () => {
  it('drops the ground and shares the rest out again', () => {
    const f = figureShares({ n: 4, shares: [0.6, 0.2, 0.15, 0.05], ground: 0 })
    expect(f[0]).toBe(0)
    expect(f[1]).toBeCloseTo(0.5)
    expect(f[2]).toBeCloseTo(0.375)
    expect(f[3]).toBeCloseTo(0.125)
  })
  it('splits evenly when the ground has everything', () => {
    expect(figureShares({ n: 3, shares: [0, 1, 0], ground: 1 })).toEqual([0.5, 0, 0.5])
  })
})

describe('pickBehind and shareOut', () => {
  it('picks the colour furthest below its share', () => {
    expect(pickBehind([0.5, 0.3, 0.2], [5, 1, 1], 1)).toBe(1)
    expect(pickBehind([0, 0.5, 0.5], [0, 10, 0], 1)).toBe(2)
    // A colour with no share never gets anything, even when every other colour is already over its share.
    expect(pickBehind([0, 0.5, 0.5], [0, 10, 10], 1)).not.toBe(0)
    expect(pickBehind([0, 0.2], [0, 10], 1)).toBe(1)
  })
  it('shares pieces out so every colour lands within one piece of its share', () => {
    const r = mulberry32(7)
    const sizes = Array.from({ length: 300 }, () => 1 + 40 * r() ** 2)
    const target = [0, 0.5, 0.3, 0.15, 0.05]
    const { colour, have } = shareOut(sizes, target, 5)
    const total = sum(sizes)
    const biggest = Math.max(...sizes)
    target.forEach((t, k) => expect(Math.abs((have[k] ?? 0) - t * total)).toBeLessThanOrEqual(biggest))
    expect(have[0]).toBe(0)
    // `colour` is in the pieces' own order and agrees with `have`.
    const recount = new Array<number>(5).fill(0)
    sizes.forEach((s, i) => { recount[colour[i] ?? 0] = (recount[colour[i] ?? 0] ?? 0) + s })
    recount.forEach((v, k) => expect(v).toBeCloseTo(have[k] ?? 0))
  })
  it('hands out the biggest pieces first, so the largest goes to the largest share and the small ones even it out', () => {
    const { colour } = shareOut([1, 1, 50, 1], [0.2, 0.8], 2)
    expect(colour[2]).toBe(1)
    // Biggest first fits 1 + 1 + 2 into halves exactly; smallest first would end 3 : 1.
    expect(shareOut([1, 1, 2], [0.5, 0.5], 2).have).toEqual([2, 2])
  })
})

describe('tieCuts', () => {
  it('cuts distinct values in proportion to the shares', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i)
    expect(tieCuts(sorted, [0.6, 0.3, 0.1])).toEqual([60, 90, 100])
  })
  it('keeps a block of equal values together and still shows every colour', () => {
    // 70 equal values (a flat, empty ground), then 30 distinct ones.
    const sorted = [...new Array<number>(70).fill(0), ...Array.from({ length: 30 }, (_, i) => 1 + i)]
    const ends = tieCuts(sorted, [0.5, 0.3, 0.2])
    expect(ends[0]).toBe(70)
    // What the block took is taken from the colours after it in proportion: 30 left, split 3 : 2.
    expect(ends).toEqual([70, 88, 100])
  })
  it('moves a cut to the nearer end of a block', () => {
    const sorted = [0, 1, 2, 3, 5, 5, 5, 5, 5, 5, 5, 5, 6, 7, 8, 9]
    // Half would end at 8, inside the 5s (4 to 12): the start (4 away) is as near as the end (4), so the start wins.
    expect(tieCuts(sorted, [0.5, 0.5])[0]).toBe(4)
    expect(tieCuts(sorted, [0.7, 0.3])[0]).toBe(12)
  })
})

describe('rampBand and thereAndBack', () => {
  it('maps a place on the ramp to the colour whose share covers it', () => {
    const band = rampBand([2, 0, 1], [0.2, 0.3, 0.5])
    expect(band(0)).toBe(2)
    expect(band(0.49)).toBe(2)
    expect(band(0.51)).toBe(0)
    expect(band(0.69)).toBe(0)
    expect(band(0.71)).toBe(1)
    expect(band(0.999)).toBe(1)
  })
  it('runs the ramp there and back along a loop', () => {
    expect(thereAndBack(0, 3)).toBe(0)
    expect(thereAndBack(1 / 6, 3)).toBeCloseTo(1)
    expect(thereAndBack(1 / 12, 3)).toBeCloseTo(0.5)
    expect(thereAndBack(3 / 12, 3)).toBeCloseTo(0.5)
    expect(thereAndBack(0.24, 3)).toBeCloseTo(1 - (0.24 * 6 - 1))
  })
})

describe('asShares', () => {
  it('turns totals into shares, and nothing into null', () => {
    expect(asShares([2, 6, 2])).toEqual([0.2, 0.6, 0.2])
    expect(asShares([0, 0])).toBeNull()
  })
})

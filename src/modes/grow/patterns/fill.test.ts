import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../../engine'
import { discCover, discCoverage, discRoom, discsToLift, flowWidth, strokeArea, strokeCoverage } from './fill'
import { figureShares, shareOut } from './shares'

const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0)

describe('flowWidth', () => {
  it('solves the width at which the strokes cover exactly what the ground leaves', () => {
    const area = 1440 * 900, cover = 0.4, sep = 20
    const lens = Array.from({ length: 220 }, (_, i) => 300 + ((i * 37) % 500))
    const total = sum(lens)
    const w = flowWidth({ cover, sep, total, count: lens.length, area, guess: false })
    const covered = sum(lens.map((l) => strokeArea(l, w)))
    expect(covered / area).toBeCloseTo(cover, 9)
  })
  it('guesses from the spacing while strokes are still coming, within its limits', () => {
    expect(flowWidth({ cover: 0.4, sep: 20, total: 0, count: 0, area: 1, guess: true })).toBeCloseTo((0.4 * 20) / 0.92)
    expect(flowWidth({ cover: 0.01, sep: 20, total: 0, count: 0, area: 1, guess: true })).toBe(0.8)
    expect(flowWidth({ cover: 0.9, sep: 20, total: 100, count: 1, area: 1e6, guess: false })).toBe(23)
  })
})

describe('strokeCoverage', () => {
  it('counts each colour\u2019s strokes, caps included, and gives the ground the rest', () => {
    const area = 1000 * 1000
    const lines = [{ len: 1000, colour: 1 }, { len: 3000, colour: 2 }, { len: 1000, colour: 2 }]
    const got = strokeCoverage(lines, 10, area, 3, 0)
    const a1 = strokeArea(1000, 10) / area, a2 = (strokeArea(3000, 10) + strokeArea(1000, 10)) / area
    expect(got[1]).toBeCloseTo(a1, 12)
    expect(got[2]).toBeCloseTo(a2, 12)
    expect(got[0]).toBeCloseTo(1 - a1 - a2, 12)
    expect(sum(got)).toBeCloseTo(1, 12)
  })
})

describe('pebbles', () => {
  const area = 800 * 600
  it('count the discs by colour and the gaps as ground', () => {
    const got = discCoverage([{ r: 100, colour: 1 }, { r: 50, colour: 2 }, { r: 50, colour: 2 }], area, 3, 0)
    expect(got[1]).toBeCloseTo((Math.PI * 1e4) / area, 12)
    expect(got[2]).toBeCloseTo((2 * Math.PI * 2500) / area, 12)
    expect(got[0]).toBeCloseTo(1 - (Math.PI * 1.5e4) / area, 12)
  })
  it('lift the smallest discs, and no more than needed, when the ground\u2019s share grows', () => {
    const r = mulberry32(3)
    const radii = Array.from({ length: 400 }, () => 3 + 30 * r() ** 2)
    const before = discCover(radii, area)
    const limit = before - 0.05
    const lift = discsToLift(radii, area, limit)
    const left = radii.filter((_, i) => !lift.includes(i))
    expect(discCover(left, area)).toBeLessThanOrEqual(limit)
    // Smallest first: every lifted disc is no bigger than every disc left.
    expect(Math.max(...lift.map((i) => radii[i] ?? 0))).toBeLessThanOrEqual(Math.min(...left))
    // No more than needed: putting the last one back would go over again.
    const last = lift[lift.length - 1] ?? -1
    expect(discCover([...left, radii[last] ?? 0], area)).toBeGreaterThan(limit)
    // Within half a percent, nothing moves.
    expect(discsToLift(radii, area, before - 0.004)).toEqual([])
  })
  it('stop dropping at the share, and wait while growing ones will fill the rest', () => {
    const big = { r: Math.sqrt((0.5 * area) / Math.PI), max: 400, grow: false }
    expect(discRoom([big], area, 0.4999)).toBe('full')
    expect(discRoom([big], area, 0.6)).toBe('drop')
    // A growing disc counts at 60 % of its largest size.
    const growing = { r: 1, max: Math.sqrt((0.2 * area) / Math.PI) / 0.6, grow: true }
    expect(discRoom([big, growing], area, 0.69)).toBe('wait')
    expect(discRoom([big, growing], area, 0.71)).toBe('drop')
  })
  it('share fill: pebble colours follow the shares and the ground keeps its share', () => {
    const r = mulberry32(11)
    const shares = [0.55, 0.2, 0.15, 0.1]
    const ground = 0
    const discs = Array.from({ length: 500 }, () => ({ r: 2 + 14 * r() ** 2, colour: 0 }))
    // Scale the discs so they cover what the ground leaves.
    const k = Math.sqrt((1 - (shares[ground] ?? 0)) / discCover(discs.map((d) => d.r), area))
    for (const d of discs) d.r *= k
    const { colour } = shareOut(discs.map((d) => Math.PI * d.r * d.r), figureShares({ n: 4, shares, ground }), 4)
    discs.forEach((d, i) => { d.colour = colour[i] ?? 0 })
    const got = discCoverage(discs, area, 4, ground)
    shares.forEach((s, i) => expect(Math.abs((got[i] ?? 0) - s)).toBeLessThan(0.005))
  })
})

import { describe, expect, it } from 'vitest'
import { at, cMax, deltaEOK, fitted, makeSwatch, oklchToOklab, rgbToOklab, simulate, type Oklch } from '../engine'
import { MAX_COUNT, oneFewer, oneMore, sameButCount, toCount } from './count'
import { makeByRule, RULES } from './rules'
import type { Pal } from './types'

const P: Pal = { colors: [at(94, 80, 0.3, 'srgb'), at(72, 60, 0.7, 'srgb'), at(50, 30, 0.8, 'srgb'), at(24, 265, 0.5, 'srgb')], shares: [0.5, 0.25, 0.15, 0.1] }
const gap = (a: Oklch, b: Oklch) => deltaEOK(oklchToOklab(a), oklchToOklab(b))
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
const turn = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180)

describe('one colour more', () => {
  it('keeps the others exactly, in order, and makes room for the new one', () => {
    for (const how of ['between', 'apart'] as const) {
      const q = oneMore(P, 'srgb', how)
      expect(q.colors).toHaveLength(5)
      expect(q.colors.filter((c) => P.colors.includes(c))).toEqual(P.colors)
      expect(sum(q.shares)).toBeCloseTo(1, 9)
      expect(Math.min(...q.shares)).toBeGreaterThan(0.015)
    }
  })
  it('gives a colour you can tell from the others, inside the gamut, up to twelve', () => {
    let p = P
    while (p.colors.length < MAX_COUNT) {
      const q = oneMore(p)
      const fresh = q.colors.find((c) => !p.colors.includes(c))!
      expect(Math.min(...p.colors.map((c) => gap(c, fresh))), `colour ${q.colors.length}`).toBeGreaterThan(0.02)
      expect(fresh.c).toBeLessThanOrEqual(cMax(fresh.l, fresh.h, 'srgb') + 1e-6)
      p = q
    }
    expect(oneMore(p)).toBe(p)
  })
  it('puts no foreign hue between two opposites: orange and blue stay orange and blue', () => {
    const two: Pal = { colors: [at(75, 60, 0.9, 'srgb'), at(40, 250, 0.9, 'srgb')], shares: [0.5, 0.5] }
    const p = toCount(two, 6)
    for (const c of p.colors) expect(Math.min(turn(c.h, 60), turn(c.h, 250)), `hue ${c.h}`).toBeLessThan(5)
  })
  it('for charts, is farther from every colour for all three kinds of eye than a step between is', () => {
    const eyes = (p: Oklch) => { const { rgb } = fitted(p, 'srgb'); return [rgb, simulate(rgb, 'deutan'), simulate(rgb, 'protan')].map((x) => rgbToOklab(x)) }
    const nearest = (q: Pal) => { const f = eyes(q.colors.find((c) => !chart.colors.includes(c))!); return Math.min(...chart.colors.map((c) => Math.min(...eyes(c).map((lab, k) => deltaEOK(lab, f[k]!))))) }
    const chart: Pal = makeByRule('data', 4, 'srgb', { count: 6 })
    expect(nearest(oneMore(chart, 'srgb', 'apart'))).toBeGreaterThan(nearest(oneMore(chart, 'srgb', 'between')))
    expect(nearest(oneMore(chart, 'srgb', 'apart'))).toBeGreaterThan(0.08)
  })
})

describe('one colour fewer', () => {
  it('joins the two closest: the one with less room goes, and its room moves to the other', () => {
    const near: Pal = { colors: [P.colors[0]!, P.colors[1]!, { ...P.colors[1]!, l: P.colors[1]!.l + 0.02 }, P.colors[3]!], shares: [0.4, 0.3, 0.2, 0.1] }
    const q = oneFewer(near)
    expect(q.colors).toEqual([near.colors[0], near.colors[1], near.colors[3]])
    expect(q.shares[1]).toBeCloseTo(0.5, 9)
  })
  it('never takes a locked colour, and stops when only locked ones are left', () => {
    const near: Pal = { colors: [P.colors[0]!, P.colors[1]!, { ...P.colors[1]!, l: P.colors[1]!.l + 0.02 }, P.colors[3]!], shares: [0.4, 0.3, 0.2, 0.1] }
    expect(oneFewer(near, [false, false, true, false]).colors).toContain(near.colors[2])
    const q = toCount(near, 2, 'srgb', [true, false, true, true])
    expect(q.colors).toEqual([near.colors[0], near.colors[2], near.colors[3]])
    expect(oneFewer(near, [true, true, true, true])).toBe(near)
  })
})

describe('a number of colours', () => {
  it('is exact for every rule, job and idea, from 2 to 12, with no two alike on screen', () => {
    for (const r of RULES) for (const n of [2, 3, 5, 7, 12]) for (const seed of [1, 2, 3]) {
      const m = makeByRule(r.id, seed, 'srgb', { count: n })
      expect(m.colors, `${r.id} ${n}`).toHaveLength(n)
      expect(m.shares, `${r.id} ${n}`).toHaveLength(n)
      expect(sum(m.shares), `${r.id} ${n}`).toBeCloseTo(1, 6)
      expect(Math.min(...m.shares), `${r.id} ${n}`).toBeGreaterThan(0)
      expect(new Set(m.colors.map((c) => makeSwatch(c).hex)).size, `${r.id} ${n} seed ${seed}`).toBe(n)
    }
  })
  it('knows a palette with one colour more or fewer from another palette', () => {
    const more = toCount(P, 6).colors, other = P.colors.map((c) => ({ ...c, h: c.h + 60 }))
    expect(sameButCount(P.colors, more)).toBe(true)
    expect(sameButCount(more, P.colors)).toBe(true)
    expect(sameButCount(P.colors, P.colors)).toBe(false)
    expect(sameButCount(other, more)).toBe(false)
    expect(sameButCount([], more)).toBe(false)
  })
  it('stays between 2 and 12 whatever is asked', () => {
    expect(toCount(P, 0).colors).toHaveLength(2)
    expect(toCount(P, 99).colors).toHaveLength(12)
    expect(toCount(P, 4)).toBe(P)
  })
})

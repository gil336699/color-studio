import { describe, expect, it } from 'vitest'
import { lightnessFor, makeSwatch, nameOf, scorePalette, valueOf, type Oklch } from '../engine'
import { CHECKS, passes } from '../lib/checks'
import { duosOf, gapOf, part, PARTED, passedBy, startAt, stripe, tellDuo } from './far'

const at = (value: number, h: number, c = 0.08): Oklch => ({ l: lightnessFor({ l: 0.5, c, h }, value), c, h })
const cs = [at(80, 90), at(62, 30), at(60, 150), at(40, 250), at(15, 300, 0.03)]
const none = cs.map(() => false)
const diff = (p: readonly Oklch[], i: number, j: number) => Math.abs(valueOf(p[i]!) - valueOf(p[j]!))

describe('Step back: which pairs', () => {
  it('shows six at most, with the closest and the farthest in value', () => {
    const d = duosOf(cs)
    expect(d).toHaveLength(6)
    expect(d[0]).toEqual([1, 2])
    expect(d.at(-1)).toEqual([0, 4])
    expect(new Set(d.map(String)).size).toBe(6)
  })
  it('shows every pair of a small palette, and always the one it is asked to keep', () => {
    expect(duosOf(cs.slice(0, 2))).toEqual([[0, 1]])
    expect(duosOf(cs.slice(0, 3))).toHaveLength(3)
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(duosOf(cs, [i, j]).map(String)).toContain(String([i, j]))
  })
  it('never shows a pair twice, from 2 to 12 colours', () => {
    for (let n = 2; n <= 12; n++) { const d = duosOf(Array.from({ length: n }, (_, i) => at(10 + i * 7, i * 40))); expect(new Set(d.map(String)).size).toBe(d.length); expect(d.length).toBe(Math.min(6, (n * (n - 1)) / 2)) }
  })
})

const failing = (p: readonly Oklch[]) => { const r = scorePalette(p.map((c) => makeSwatch(c)), 'any'); return CHECKS.filter((c) => !passes(c.id, r.find((x) => x.id === c.id)?.verdict)).map((c) => c.id as string) }
const loses = (cs: readonly Oklch[]) => { const was = failing(cs); return (p: readonly Oklch[]) => failing(p).filter((x) => !was.includes(x)) }

describe('Step back: moving two apart', () => {
  it('moves them apart, nothing else, and keeps their hues', () => {
    const p = part(cs, [1, 2], { locked: none })!.colors
    expect(diff(p, 1, 2)).toBeGreaterThanOrEqual(PARTED - 1)
    expect(gapOf(p, [1, 2])).toBeGreaterThanOrEqual(PARTED)
    for (const k of [0, 3, 4]) expect(p[k]).toBe(cs[k])
    expect([p[1]!.h, p[2]!.h]).toEqual([30, 150])
  })
  it('leaves a locked colour, also at the edge, and gives up when both are locked', () => {
    const p = part(cs, [1, 2], { locked: [false, true, false, false, false] })!.colors
    expect(p[1]).toBe(cs[1])
    expect(gapOf(p, [1, 2])).toBeGreaterThanOrEqual(PARTED)
    const light = [at(96, 90, 0.01), at(94, 200, 0.01)], q = part(light, [0, 1], { locked: [false, true] })!.colors
    expect(q[1]).toBe(light[1])
    expect(gapOf(q, [0, 1])).toBeGreaterThanOrEqual(PARTED)
    expect(part(cs, [1, 2], { locked: [false, true, true, false, false] })).toBeNull()
  })
  it('keeps pure white white and black black, when the other one can move', () => {
    const white: Oklch = { l: 1, c: 0, h: 0 }, black: Oklch = { l: 0, c: 0, h: 0 }
    const p = part([white, at(96, 0, 0), black, at(5, 0, 0)], [0, 1], { locked: none })!.colors
    expect(p[0]).toBe(white)
    const q = part([white, at(96, 0, 0), black, at(5, 0, 0)], [2, 3], { locked: none })!.colors
    expect(q[2]).toBe(black)
  })
  it('keeps the order from light to dark when there is room', () => {
    const p = part([at(75, 70), at(60, 60), at(57, 90), at(30, 40)], [1, 2], { locked: none })!.colors.map(valueOf)
    expect([...p].sort((a, b) => b - a)).toEqual(p)
  })
  it('reaches the gap inside what a press can print, or says it cannot', () => {
    // A made-up press: nothing darker than 20 or lighter than 92.
    const fit = (c: Oklch): Oklch => { const v = valueOf(c); return v < 20 ? { ...c, l: lightnessFor(c, 20) } : v > 92 ? { ...c, l: lightnessFor(c, 92) } : c }
    const p = part([at(20, 0, 0), at(22, 0, 0), at(60, 30)], [0, 1], { locked: none, fit })!.colors
    expect(gapOf(p, [0, 1])).toBeGreaterThanOrEqual(PARTED)
    expect(Math.min(...p.map(valueOf))).toBeGreaterThan(19.9)
    const flat = (c: Oklch): Oklch => ({ ...c, l: lightnessFor(c, Math.min(60, Math.max(52, valueOf(c)))) })
    expect(part([at(55, 0), at(57, 90)], [0, 1], { locked: none, fit: flat })).toBeNull()
  })
  it('costs no check that passed, over 60 palettes, or names the one it costs', () => {
    let named = 0, moves = 0
    for (let seed = 0; seed < 60; seed++) {
      const n = 4 + (seed % 5), p = Array.from({ length: n }, (_, i) => at(12 + (i * 80) / (n - 1) + ((seed * 7 + i * 13) % 5), (seed * 47 + i * 137.5) % 360, 0.04 + ((seed + i) % 4) * 0.03))
      const l = loses(p), d = duosOf(p)[0]!, r = part(p, d, { locked: p.map(() => false), loses: l })
      if (!r) continue
      moves++
      expect(r.loses).toEqual(l(r.colors))
      if (r.loses.length) named++
    }
    expect(moves).toBeGreaterThan(20)
    expect(named / moves).toBeLessThan(0.35)
  })
  it('names the colour that was passed, and nothing when the order holds', () => {
    const a = [at(75, 70), at(68, 60), at(65, 90)]
    expect(passedBy(a, [a[0]!, at(82, 60), a[2]!], [1, 2])).toEqual([1, 0, true])
    expect(passedBy(a, [a[0]!, a[1]!, at(50, 90)], [1, 2])).toBeNull()
  })
  it('asks the press only a few times', () => {
    let n = 0
    part([at(50, 0), at(52, 90), at(70, 200)], [0, 1], { locked: none, fit: (c) => { n++; return c } })
    expect(n).toBeLessThan(30)
  })
  it('does not touch two that are far apart already', () => expect(part(cs, [0, 4], { locked: none })).toBeNull())
})

describe('Step back: what it says', () => {
  const names = cs.map((c) => nameOf(c))
  it('gives the real values, and never tells someone who saw right to try again', () => {
    expect(tellDuo(cs, names, [1, 2], 2)).toMatch(/values 62 and 60, only 2 apart/)
    expect(tellDuo([at(50, 20), at(50, 200)], ['A', 'B'], [0, 1], 0)).toMatch(/both are value 50/)
    expect(tellDuo(cs, names, [0, 4], 2)).toMatch(/65 apart. That is a lot/)
    expect(tellDuo(cs, names, [0, 1], 17)).toMatch(/No pair here is much closer/)
    expect(tellDuo(cs.slice(0, 2), names, [0, 1], 18, true)).toMatch(/two colours are well apart/)
  })
  it('the words and the button agree at the limit', () => {
    for (const v of [63.4, 63.5, 63.7, 64, 64.4]) { const two = [at(50, 20), at(v, 200)]; expect(/not much/.test(tellDuo(two, ['A', 'B'], [0, 1], 0))).toBe(part(two, [0, 1], { locked: none }) !== null) }
  })
})

it('stripes are whole dots, from wide to one dot, and start near 4 px', () => {
  for (const dpr of [1, 1.5, 2, 3]) {
    const w = Array.from({ length: 21 }, (_, i) => stripe(i / 20, dpr))
    expect(w[0]).toBe(8 * dpr)
    expect(w.at(-1)).toBe(1)
    expect(w.every((x, i) => Number.isInteger(x) && (i === 0 || x <= w[i - 1]!))).toBe(true)
    expect(stripe(startAt(dpr), dpr) / dpr).toBeCloseTo(4, 0)
  }
})

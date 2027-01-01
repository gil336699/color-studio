import { describe, expect, it } from 'vitest'
import { cMax, deltaEOK, oklchToOklab, parseHex, rgbToOklch, type Oklch } from '../engine'
import { colourOf, cutAt, CUTS, isNew, pointOf, spotAt, START } from './thing'

const wall = (l: number, h: number) => cMax(l, h, 'srgb')
const of = (hex: string) => rgbToOklch(parseHex(hex)!)
const far = (a: Oklch, b: Oklch) => deltaEOK(oklchToOklab(a), oklchToOklab(b))

/** Someone who always points at the place closest to the thing, give or take `shaky`. */
function find(hex: string, steps: number, shaky = 0): Oklch {
  const t = of(hex)
  let from = START, c: Oklch = t, seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let s = 0; s < steps; s++) {
    const cut = cutAt(s)
    let best = Infinity, x = 0, y = 0
    for (let i = 0; i <= 36; i++) for (let j = 0; j <= 24; j++) { const d = far(colourOf(cut, from, i / 36, j / 24, wall), t) + shaky * rnd(); if (d < best) { best = d; x = i / 36; y = j / 24 } }
    c = colourOf(cut, from, x, y, wall)
    from = spotAt(cut, from, x, y)
  }
  return c
}
const THINGS = { lemon: '#e8c92c', leaf: '#3f5d2a', tomato: '#b92a1c', cup: '#2b4f8c', skin: '#c8987a', grey: '#8c8b88', black: '#1f1e1f', paper: '#efeeea', mint: '#a8d5c0', plum: '#4a2238' }

describe('Bring a thing', () => {
  it.each(Object.entries(THINGS))('three places find the colour of %s', (_, hex) => {
    expect(far(find(hex, CUTS.length), of(hex))).toBeLessThan(0.012)
    expect(far(find(hex, CUTS.length, 0.05), of(hex))).toBeLessThan(0.03)
  })
  it('going closer does not lose it again', () => {
    for (const hex of Object.values(THINGS)) expect(far(find(hex, CUTS.length + 3), of(hex))).toBeLessThan(0.012)
  })
  it('puts the ring of the next map on the last answer', () => {
    let from = START
    for (const [s, x, y] of [[0, 0.02, 0.97], [1, 0.9, 0.05], [2, 0.3, 0.8], [3, 0.5, 0.1], [4, 1, 0]] as const) {
      from = spotAt(cutAt(s), from, x, y)
      const next = cutAt(s + 1), p = pointOf(next, from), again = spotAt(next, from, p.x, p.y)
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(1)
      for (const side of ['x', 'y', 'vivid'] as const) expect(again[side]).toBeCloseTo(from[side], 9)
    }
  })
  it('goes round the hues without an edge', () => {
    const red = spotAt(CUTS[1]!, { x: 0.05, y: 0.5, vivid: 0.5 }, 0, 0.5)
    expect(red.x).toBeCloseTo(0.88, 6)
  })
  it('knows the same colour again', () => {
    expect(isNew(of('#e8c92c'), [of('#e7c82d')])).toBe(false)
    expect(isNew(of('#e8c92c'), [of('#3f5d2a')])).toBe(true)
    expect(isNew(of('#e8c92c'), [])).toBe(true)
  })
})

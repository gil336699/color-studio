import { describe, expect, it } from 'vitest'
import { peakNm, peakWord, structural, spacingAt, sizeWords, mixes, GROWN_NM } from './structural'

describe('structural colour from a pattern too fine to see', () => {
  it('a keratin–air sponge with 180 nm spacing reflects about 450 nm: blue, as in a jay’s feather', () => {
    expect(peakNm(180)).toBeCloseTo(450, 1)
    expect(peakWord(peakNm(180))).toBe('blue')
    const [r, g, b] = structural(180)
    expect(b).toBeGreaterThan(g)
    expect(b).toBeGreaterThan(r)
  })
  it('wider spacing picks longer wavelengths: green, then red', () => {
    expect(peakWord(peakNm(212))).toBe('green')
    expect(peakWord(peakNm(266))).toBe('red')
    const green = structural(212)
    expect(green[1]).toBeGreaterThan(green[2])
  })
  it('too coarse to pick one colour, it scatters them all: white', () => {
    const [r, g, b] = structural(900)
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.03)
    expect(g).toBeGreaterThan(0.5)
  })
})

describe('the Size scale', () => {
  it('runs from the marks as grown (about 4 mm) down to 120 nm, always smaller', () => {
    expect(spacingAt(0)).toBe(GROWN_NM)
    expect(spacingAt(1)).toBeCloseTo(120, 6)
    // The visible marks get the first 30 % of the scale; the rainbow (red 700 nm to violet 400 nm) gets a wide stretch.
    expect(spacingAt(0.3)).toBeCloseTo(8e5, 0)
    const at = (nm: number) => { let u = 0; while (u < 1 && 2 * 1.25 * spacingAt(u) > nm) u += 0.001; return u }
    expect(at(400) - at(700)).toBeGreaterThan(0.2)
    let prev = Infinity
    for (let u = 0; u <= 1.0001; u += 0.02) { const d = spacingAt(u); expect(d).toBeLessThanOrEqual(prev); prev = d }
  })
  it('says what you would see at each stage', () => {
    expect(sizeWords(4e6)).toMatch(/4\.0 mm apart\.$/)
    expect(sizeWords(30000)).toMatch(/mix in your eye/)
    expect(sizeWords(900)).toMatch(/white/)
    expect(sizeWords(180)).toMatch(/blue/)
  })
  it('keeps marks 0.4 mm and more apart visible: a 20/20 eye resolves them from arm’s length', () => {
    expect(mixes(5e5).eye).toBe(0)
    expect(mixes(4e5).eye).toBe(0)
    expect(sizeWords(5e5)).not.toMatch(/mix|small/)
    expect(sizeWords(3e5)).toMatch(/start to blur/)
    expect(mixes(2e5).eye).toBeLessThan(0.6)
  })
  it('mixes in the eye before pigment gives way to a feather’s sponge', () => {
    expect(mixes(GROWN_NM).eye).toBe(0)
    expect(mixes(1e5).eye).toBeGreaterThan(0.9)
    expect(mixes(1e5).feather).toBe(0)
    expect(mixes(400).feather).toBe(1)
  })
})

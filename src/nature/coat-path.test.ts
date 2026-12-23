import { describe, expect, it } from 'vitest'
import { PATH, GROUND, sForGround, cutsFor, bandShares, animalFor, animalOf, between, blendAt, filledState, hexOklab, OLD_COLOURS, underSpeckles } from './coat-path'
import { MAX_STOPS } from './coat-gl'
import { splitWhisper } from '../lib/tips'

describe('the path of animals', () => {
  it('fits in the shaders, so no animal grows as another', () => {
    expect(PATH.length).toBeLessThanOrEqual(MAX_STOPS)
  })
  it('leaves less ground at every step, so one slider is the animal, the chemistry and the shares at once', () => {
    for (let i = 1; i < GROUND.length; i++) expect(GROUND[i]!).toBeLessThan(GROUND[i - 1]!)
  })
  it('each animal’s shares add up to 1, and its cuts rise', () => {
    for (const a of PATH) {
      expect(a.shares.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6)
      expect(a.cuts[1]).toBeGreaterThan(a.cuts[0])
    }
  })
  it('keeps every coat stable: diffusion stays under a quarter per step (bigger marks slow the reactions instead)', () => {
    for (const a of PATH) {
      expect(a.scale).toBeGreaterThanOrEqual(0.4)
      // The shader holds the size (with its place-to-place differences) between 0.5 and 2.7.
      expect(a.scale).toBeLessThanOrEqual(2)
      const ds = Math.min(1, Math.max(a.scale * a.scale, 0.5)) // as the shader clamps it
      expect(0.2097 * ds).toBeLessThanOrEqual(0.25)
    }
  })
  it('stretches only stripy coats, and within what still makes stripes', () => {
    for (const a of PATH) expect(a.aniso).toBeGreaterThanOrEqual(0)
    expect(PATH.find((a) => a.id === 'zebra')!.aniso).toBeGreaterThan(0)
    expect(PATH.find((a) => a.id === 'mappa')!.aniso).toBe(0)
  })
  it('says what each animal is in one sentence a child can follow, with the grown-up fact behind Why?', () => {
    for (const a of PATH) {
      const [shown, rest] = splitWhisper(`${a.name}: ${a.kid}\n${a.adult}`)
      expect(shown).toBe(`${a.name}: ${a.kid}`)
      expect(rest).toBe(a.adult)
      expect(a.kid.split(/\s+/).length).toBeLessThanOrEqual(24)
    }
  })
  it('calls the patterns reaction–diffusion, not "Turing" (with Du/Dv = 2 they need a seed: Turing-like at best)', () => {
    for (const a of PATH) expect(`${a.kid} ${a.adult}`).not.toMatch(/turing/i)
  })
})

describe('sForGround', () => {
  it('finds each animal from its own ground share', () => {
    GROUND.forEach((g, k) => expect(sForGround(g)).toBeCloseTo(k, 6))
  })
  it('moves steadily between animals, and stops at the ends', () => {
    let prev = -1
    for (let g = 0.9; g >= 0.05; g -= 0.01) { const s = sForGround(g); expect(s).toBeGreaterThanOrEqual(prev); prev = s }
    expect(sForGround(0.99)).toBe(0)
    expect(sForGround(0.01)).toBe(PATH.length - 1)
  })
})

describe('cutsFor', () => {
  const ramp = Float32Array.from({ length: 1000 }, (_, i) => i / 1000)
  it('cuts the coat so each colour covers exactly its share', () => {
    const shares = [0.5, 0.2, 0.3]
    const got = bandShares(ramp, cutsFor(ramp, shares))
    got.forEach((g, i) => expect(g).toBeCloseTo(shares[i]!, 2))
  })
  it('never cuts inside the flat ground, where noise would turn into speckles', () => {
    const flat = Float32Array.from({ length: 1000 }, (_, i) => (i < 800 ? 0.0001 * (i % 7) : 0.3))
    const c = cutsFor(flat, [0.3, 0.7])
    expect(c[0]).toBeGreaterThanOrEqual(0.012)
  })
  it('always rises, even where the coat has no spread', () => {
    const same = new Float32Array(500).fill(0.25)
    const c = cutsFor(same, [0.2, 0.2, 0.2, 0.4])
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThan(c[i - 1]!)
  })
  it('takes shares that do not add up to 1', () => {
    const got = bandShares(ramp, cutsFor(ramp, [2, 1, 1]))
    expect(got[0]).toBeCloseTo(0.5, 2)
  })
})

describe('words and palettes', () => {
  it('finds animals by name and by pattern', () => {
    const id = (w: string) => PATH[animalFor(w)]?.id
    expect(id('zebra')).toBe('zebra')
    expect(id('Stripes!')).toBe('zebra')
    expect(id('bee frog')).toBe('leucomelas')
    expect(id('sea bunny')).toBe('bunny')
    expect(id('giraffe')).toBe('giraffe')
    expect(id('maze')).toBe('mappa')
    expect(id('spots')).toBe('azureus')
    expect(id('poison dart frog')).toBe('azureus')
    expect(id('tiger')).toBe('zebra')
    expect(id('turtle')).toBe('turtle')
    expect(id('crab')).toBe('crab')
    expect(id('honeycomb')).toBe('moray')
    expect(id('mackerel')).toBe('mackerel')
    expect(id('jewel bug')).toBe('bug')
    expect(id('mandarin fish')).toBe('mandarin')
    expect(id('nudibranch')).toBe('bunny')
    expect(animalFor('blueberry')).toBe(-1)
  })
  it('every animal answers to its own name and short name, and no two share an id', () => {
    expect(new Set(PATH.map((a) => a.id)).size).toBe(PATH.length)
    PATH.forEach((a, k) => {
      expect(animalFor(a.name)).toBe(k)
      expect(animalFor(a.short)).toBe(k)
    })
  })
  it('knows an animal’s own palette, in order', () => {
    PATH.forEach((a, k) => expect(animalOf([...a.colours])).toBe(k))
    expect(animalOf([...PATH[0]!.colours].reverse())).toBe(-1)
  })
  it('between animals: each holds its own colours round its stop, and shares still add up to 1', () => {
    expect(blendAt(3)).toBe(0)
    expect(blendAt(3.2)).toBe(0)
    expect(blendAt(3.9)).toBe(1)
    const at = between(4)
    expect(at.colours[0]![0]).toBeCloseTo(hexOklab(PATH[4]!.colours[0])[0], 6)
    for (const sp of [0, 0.5, 2.3, 7.7, 8]) expect(between(sp).shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
  })
})

describe('typed animals', () => {
  it('finds every animal by its full and short name, whatever other scenes know the words', () => {
    PATH.forEach((a, k) => { expect(animalFor(a.name), a.name).toBe(k); expect(animalFor(a.short), a.short).toBe(k) })
  })
  it('hears "a giraffe", "leopard print" and "the zebra!"', () => {
    const at = (id: string) => PATH.findIndex((a) => a.id === id)
    expect(animalFor('a giraffe')).toBe(at('giraffe'))
    expect(animalFor('Leopard print')).toBe(at('leopard'))
    expect(animalFor('the zebra!')).toBe(at('zebra'))
    for (const w of ['blue', 'leaf', 'a', 'print', 'dusk']) expect(animalFor(w), w).toBe(-1)
  })
})

describe('coat maths for speckles and pale dots', () => {
  it('leaves room under the speckles, so each colour still covers its share', () => {
    const s = [0.6, 0.1, 0.3]
    expect(underSpeckles(s, 0)).toEqual(s)
    const fine = 0.8, u = underSpeckles(s, fine), m = u[2]!
    expect(u.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
    // What you see: the marks plus the speckles laid over the rest, and the rest less what the speckles cover.
    expect(m + (1 - m) * m * fine).toBeCloseTo(s[2]!, 9)
    expect(u[0]! * (1 - m * fine)).toBeCloseTo(s[0]!, 9)
    expect(u[1]! * (1 - m * fine)).toBeCloseTo(s[1]!, 9)
  })
  it('starts a coat of pale dots from a state its chemistry holds still', () => {
    for (const a of PATH.filter((x) => x.family === 'holes')) {
      const [u, v] = filledState(a.f, a.k)
      expect(v).toBeGreaterThan(0.2)
      expect(-u * v * v + a.f * (1 - u)).toBeCloseTo(0, 12)
      expect(u * v * v - (a.f + a.k) * v).toBeCloseTo(0, 12)
    }
    expect(filledState(0.034, 0.063)).toEqual([1, 0])
  })
  it('still knows the giraffe 0.5 saved, by its old colours', () => {
    const old = OLD_COLOURS.giraffe!
    expect(old).toHaveLength(3)
    expect(old).not.toEqual(PATH.find((a) => a.id === 'giraffe')!.colours)
  })
})

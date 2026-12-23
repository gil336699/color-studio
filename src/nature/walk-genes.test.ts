import { describe, expect, it } from 'vitest'
import { plateWeight, platesShowing, shiftDelta, walkGenes } from './walk-genes'
import { NO_GENES, type Genome } from './genome'

const G = (o: Partial<Genome>): Genome => ({ ...NO_GENES, family: 'spots', f: 0.03, k: 0.06, scale: 1, aniso: 0, skin: [0, 0, 0, 0], colours: ['#ffffff', '#000000'], shares: [0.5, 0.5], ...o })

describe('plateWeight', () => {
  it('shows all of the plates at their animal and none from halfway to the next', () => {
    expect(plateWeight(3, 3)).toBe(1)
    expect(plateWeight(3.2, 3)).toBe(1)
    expect(plateWeight(3.5, 3)).toBe(0)
    expect(plateWeight(2.5, 3)).toBe(0)
    expect(plateWeight(3.4, 3)).toBeGreaterThan(0)
    expect(plateWeight(3.4, 3)).toBeLessThan(1)
  })
})

describe('walkGenes', () => {
  it('eases a set stripe direction in and out', () => {
    const A = G({}), B = G({ angle: 1 })
    expect(walkGenes(A, B, 0, null, 0).angleW).toBe(0)
    expect(walkGenes(A, B, 1, null, 0)).toMatchObject({ angle: 1, angleW: 1 })
    expect(walkGenes(A, B, 0.5, null, 0).angleW).toBe(0.5)
  })
  it('blends two directions the short way round (a direction and its opposite are the same stripes)', () => {
    const A = G({ angle: 0.1 }), B = G({ angle: Math.PI - 0.1 })
    const a = walkGenes(A, B, 0.5, null, 0).angle!
    // Halfway between 0.1 and π − 0.1 the short way is 0 (or π), not π/2.
    expect(Math.min(Math.abs(a), Math.abs(Math.abs(a) - Math.PI))).toBeLessThan(1e-9)
  })
  it('takes plate genes from the plated animal only, at the given weight', () => {
    const P = G({ plates: { size: 20, relax: 2, spread: 0 }, net: 2, follow: 0.5, vary: 0.4, tint: 0.1 })
    expect(walkGenes(G({}), P, 0.5, P, 0.5)).toMatchObject({ net: 1, follow: 0.25, vary: 0.2, tint: 0.05 })
    expect(walkGenes(G({}), P, 0.5, null, 1)).toMatchObject({ net: 0, follow: 0, vary: 0, tint: 0 })
  })
})

describe('shiftDelta', () => {
  it('is nothing when neither animal shifts, and fades a shift out toward one that does not', () => {
    expect(shiftDelta(G({}), G({}), 0.5)).toBeNull()
    const S = G({ colours2: ['#ff0000', '#000000'] })
    const d0 = shiftDelta(S, G({}), 0)!, d1 = shiftDelta(S, G({}), 1)!
    expect(Math.hypot(...d0[0]!)).toBeGreaterThan(0.1)
    expect(Math.hypot(...d1[0]!)).toBeLessThan(1e-12)
    expect(Math.hypot(...d0[1]!)).toBeLessThan(1e-12)
  })
})

describe('platesShowing', () => {
  const gs = [{ plates: null }, { plates: {} }, { plates: null }]
  it('at a stop, only that animal counts (a plated neighbour does not switch off the drift nudge)', () => {
    expect(platesShowing(gs, 0, 1, 0)).toBe(false)
    expect(platesShowing(gs, 1, 2, 0)).toBe(true)
    expect(platesShowing(gs, 2, 2, 0)).toBe(false)
  })
  it('between two animals, plates on either side count', () => {
    expect(platesShowing(gs, 0, 1, 0.5)).toBe(true)
    expect(platesShowing(gs, 1, 2, 0.5)).toBe(true)
    expect(platesShowing(gs, 1, 2, 1)).toBe(false)
  })
})

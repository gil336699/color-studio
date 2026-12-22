import { describe, expect, it } from 'vitest'
import { BLEND, countRuns, easeCuts, fieldCuts, runAt, tableMix, tableValue } from './fieldmap'

/** 1000 distinct field values, 0 to 0.999, sorted. */
const uniform = Float32Array.from({ length: 1000 }, (_, i) => i / 1000)

describe('fieldCuts and countRuns', () => {
  it('cuts the field at quantiles along the ramp, so each colour covers its share', () => {
    // Palette order: colour 2 is the ground end (60 %), then colour 0 (30 %), then colour 1 (10 %).
    const order = [2, 0, 1]
    const shares = [0.3, 0.1, 0.6]
    const { cuts } = fieldCuts(uniform, order, shares)
    expect(cuts.length).toBe(2)
    expect(cuts[0]).toBeCloseTo(0.6, 3)
    expect(cuts[1]).toBeCloseTo(0.9, 3)
    const got = countRuns(uniform, cuts, order, 3)
    expect(got[0]).toBeCloseTo(0.3, 3)
    expect(got[1]).toBeCloseTo(0.1, 3)
    expect(got[2]).toBeCloseTo(0.6, 3)
  })
  it('keeps a flat ground whole and counts what each colour really gets', () => {
    // 70 % empty ground (all zero), then a spread of busy values.
    const field = Float32Array.from({ length: 1000 }, (_, i) => (i < 700 ? 0 : (i - 699) / 300))
    const order = [0, 1, 2]
    const { cuts } = fieldCuts(field, order, [0.5, 0.3, 0.2])
    const got = countRuns(field, cuts, order, 3)
    expect(got[0]).toBeCloseTo(0.7, 3)
    // The other two split what is left in their own ratio, 3 : 2.
    expect(got[1]).toBeCloseTo(0.18, 2)
    expect(got[2]).toBeCloseTo(0.12, 2)
  })
  it('tops the colour table a little past the last cut', () => {
    const { cuts, lo, hi } = fieldCuts(uniform, [0, 1, 2], [0.5, 0.3, 0.2])
    expect(lo).toBe(0)
    expect(hi).toBeCloseTo((cuts[1] ?? 0) * 1.6, 5)
  })
  it('counts every value past the last cut as the far end', () => {
    expect(countRuns([0, 0.2, 0.5, 0.9, 5], [0.3, 0.8], [1, 2, 0], 3)).toEqual([0.4, 0.4, 0.2])
  })
})

describe('the colour table', () => {
  const cuts = [0.4, 0.7]
  it('finds the run a value falls in', () => {
    expect(runAt(0.1, cuts)).toBe(0)
    expect(runAt(0.4, cuts)).toBe(1)
    expect(runAt(0.69, cuts)).toBe(1)
    expect(runAt(3, cuts)).toBe(2)
  })
  it('is pure in the middle of each run and half-and-half at a cut', () => {
    expect(tableMix(0.55, cuts, 0, 1, 3, false)).toEqual([1, 1, 0])
    const [a, b, t] = tableMix(0.4, cuts, 0, 1, 3, false)
    expect([a, b]).toEqual([0, 1])
    expect(t).toBeCloseTo(0.5)
    // Just below the cut, still mostly the colour before it, blending toward the next.
    const below = tableMix(0.4 - 1e-6, cuts, 0, 1, 3, false)
    expect(below[0]).toBe(0)
    expect(below[1]).toBe(1)
    expect(below[2]).toBeCloseTo(0.5, 3)
  })
  it('blends only over the outer fifth of a run', () => {
    // Run 1 spans 0.4 to 0.7: its inner 60 % (0.46 to 0.64) is pure.
    expect(tableMix(0.4 + 0.3 * BLEND + 1e-6, cuts, 0, 1, 3, false)).toEqual([1, 1, 0])
    expect(tableMix(0.7 - 0.3 * BLEND - 1e-6, cuts, 0, 1, 3, false)).toEqual([1, 1, 0])
    expect(tableMix(0.41, cuts, 0, 1, 3, false)[2]).toBeGreaterThan(0.5)
    expect(tableMix(0.69, cuts, 0, 1, 3, false)[2]).toBeLessThan(0.5)
  })
  it('makes flat steps in step mode, and never a run past the last colour', () => {
    expect(tableMix(0.4, cuts, 0, 1, 3, true)).toEqual([1, 1, 0])
    // Old cuts for five colours, read with three: the run is held at the far end.
    expect(tableMix(0.95, [0.2, 0.4, 0.6, 0.8], 0, 1, 3, true)).toEqual([2, 2, 0])
  })
  it('spends most entries on the low values', () => {
    expect(tableValue(0, 1024, 2)).toBe(0)
    expect(tableValue(1023, 1024, 2)).toBe(2)
    expect(tableValue(512, 1024, 1)).toBeCloseTo(0.25, 2)
  })
})

describe('easeCuts', () => {
  it('moves part of the way to new cuts, and jumps when the count changes', () => {
    const eased = easeCuts([0.2, 0.6], [0.4, 0.8], 0.45)
    expect(eased[0]).toBeCloseTo(0.29, 9)
    expect(eased[1]).toBeCloseTo(0.69, 9)
    expect(easeCuts([0.2], [0.4, 0.8], 0.45)).toEqual([0.4, 0.8])
    const fromNothing = easeCuts([0.2, Infinity], [0.4, 0.8], 0.45)
    expect(fromNothing[0]).toBeCloseTo(0.29, 9)
    expect(fromNothing[1]).toBe(0.8)
  })
})

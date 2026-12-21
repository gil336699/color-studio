import { describe, expect, it } from 'vitest'
import { displayRgb, inside, isLight } from './raster'
import { oklchToOklab, rgbToLabD65, rgbToOklab, valueOf } from '../engine'

describe('displayRgb', () => {
  it('squint shows value only: a grey of the same CIELAB L* (luminance), not the same OKLab L', () => {
    const p = { l: 0.6, c: 0.15, h: 30 }
    const g = displayRgb(oklchToOklab(p), 'srgb', { vision: 'normal', squint: true })
    expect(g[0]).toBeCloseTo(g[1], 6)
    expect(g[1]).toBeCloseTo(g[2], 6)
    expect(rgbToLabD65(g)[0]).toBeCloseTo(valueOf(p), 4)
    expect(Math.abs(rgbToOklab(g)[0] - 0.6)).toBeGreaterThan(0.005)
  })
  it('a deuteranope look makes red and green closer than they are', () => {
    const r = rgbToOklab([0.8, 0.2, 0.2]), gr = rgbToOklab([0.3, 0.6, 0.2])
    const d = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
    const sim = (lab: typeof r) => rgbToOklab(displayRgb(lab, 'srgb', { vision: 'deutan', squint: false }))
    expect(d(sim(r), sim(gr))).toBeLessThan(d(r, gr) * 0.6)
  })
  it('clips colours outside the canvas gamut instead of wrapping', () => {
    const out = displayRgb(oklchToOklab({ l: 0.7, c: 0.4, h: 145 }), 'srgb', { vision: 'normal', squint: false })
    for (const v of out) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
  })
})

describe('inside and isLight', () => {
  it('P3 holds a green sRGB cannot', () => {
    const lab = oklchToOklab({ l: 0.8, c: 0.3, h: 145 }) // sRGB tops out at 0.252 here, P3 at 0.341
    expect(inside(lab, 'srgb')).toBe(false)
    expect(inside(lab, 'p3')).toBe(true)
  })
  it('marks over white are dark, over black light', () => {
    expect(isLight([1, 1, 1])).toBe(true)
    expect(isLight([0, 0, 0])).toBe(false)
  })
})

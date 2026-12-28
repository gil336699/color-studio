import { describe, expect, it } from 'vitest'
import { labelEvery, MIN_TEXT, plotScale, textUnits } from './plot-text'

describe('text on a drawing that shrinks', () => {
  it('is never under 11 px on screen, from a small phone up', () => {
    // The drawing's box on 320, 375, 390 and 768 px wide screens, a sideways phone and a desktop.
    for (const [w, h] of [[272, 128], [327, 153], [342, 160], [720, 190], [316, 148], [684, 320]] as const) {
      const s = plotScale(w, h, 640, 300)
      expect(textUnits(s) * s).toBeGreaterThanOrEqual(MIN_TEXT - 1e-9)
    }
  })
  it('stays 12 on a full-size drawing, and before the size is known', () => {
    expect(textUnits(1.07)).toBe(12)
    expect(textUnits(plotScale(0, 0, 640, 300))).toBe(12)
  })
  it('skips labels only when they would touch', () => {
    expect(labelEvery(110, 12, 2)).toBe(1)
    expect(labelEvery(50, 12, 4)).toBe(1)
    expect(labelEvery(48, 22, 2)).toBe(1)
    expect(labelEvery(48, 22, 4)).toBe(2)
  })
})

import { describe, expect, it } from 'vitest'
import { spanAt } from './strip-hit'

describe('spanAt', () => {
  const spans = [{ left: 0, right: 24 }, { left: 28, right: 52 }, { left: 56, right: 300 }]
  it('finds the colour that contains the point', () => {
    expect(spanAt(spans, 10)).toBe(0)
    expect(spanAt(spans, 40)).toBe(1)
    expect(spanAt(spans, 200)).toBe(2)
  })
  it('a point in a gap goes to the nearer colour', () => {
    expect(spanAt(spans, 25)).toBe(0)
    expect(spanAt(spans, 27)).toBe(1)
    expect(spanAt(spans, 54.5)).toBe(2)
  })
  it('outside the strip goes to the end colour; no colours gives -1', () => {
    expect(spanAt(spans, -30)).toBe(0)
    expect(spanAt(spans, 900)).toBe(2)
    expect(spanAt([], 5)).toBe(-1)
  })
})

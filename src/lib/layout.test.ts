import { describe, expect, it } from 'vitest'
import { swatchRows } from './layout'

describe('swatchRows', () => {
  it('keeps one row while every swatch has room for a name', () => {
    expect(swatchRows(5, 800)).toBe(1)
    expect(swatchRows(12, 1200)).toBe(1)
  })
  it('goes to even rows when swatches would get too narrow', () => {
    expect(swatchRows(8, 410)).toBe(2) // 1024 px window: 8 swatches of 46 px become 2 rows of 4 at 98 px
    expect(swatchRows(8, 680)).toBe(2) // 80 px each would cut "Terracotta"
    expect(swatchRows(12, 350)).toBe(3) // a phone: 3 rows of 4
    expect(swatchRows(5, 0)).toBe(1) // not measured yet
  })
})

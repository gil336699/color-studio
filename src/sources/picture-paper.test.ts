import { describe, expect, it } from 'vitest'
import { paperIsDark } from './picture'

describe('paperIsDark', () => {
  const light = { l: 0.95, c: 0.01, h: 90 }, dark = { l: 0.2, c: 0.02, h: 260 }, mid = { l: 0.6, c: 0.1, h: 30 }
  it('the ground is the colour with the biggest share, wherever it sits in the palette', () => {
    expect(paperIsDark({ colors: [light, mid, dark], shares: [0.1, 0.2, 0.7] })).toBe(true)
    expect(paperIsDark({ colors: [dark, mid, light], shares: [0.1, 0.2, 0.7] })).toBe(false)
  })
  it('a light ground is not dark', () => {
    expect(paperIsDark({ colors: [light, dark], shares: [0.6, 0.4] })).toBe(false)
  })
})

import { coatOrder } from './picture'
describe('coatOrder', () => {
  const light = { l: 0.95, c: 0.01, h: 90 }, mid = { l: 0.6, c: 0.1, h: 30 }, dark = { l: 0.2, c: 0.02, h: 260 }, mid2 = { l: 0.8, c: 0.05, h: 60 }
  it('lays the colour with the most room down as the ground, wherever it sits', () => {
    expect(coatOrder([light, mid, dark], [0.1, 0.2, 0.7])[0]).toBe(2)
    expect(coatOrder([light, mid, dark], [0.6, 0.2, 0.2])[0]).toBe(0)
  })
  it('then the rest from nearest in value to furthest, so marks have soft edges and strong cores', () => {
    expect(coatOrder([light, mid, dark, mid2], [0.5, 0.2, 0.2, 0.1])).toEqual([0, 3, 1, 2])
  })
})

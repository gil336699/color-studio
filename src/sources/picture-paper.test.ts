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

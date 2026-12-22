import { describe, expect, it } from 'vitest'
import { parseHex, rgbToOklch, valueOf, type Oklch } from '../../engine'
import { paint } from './draw'

const red: Oklch = rgbToOklch([1, 0, 0])
const grey = (hex: string) => { const rgb = parseHex(hex as `#${string}`); if (!rgb) throw new Error(hex); return rgb }

describe('paint', () => {
  it('draws the colour itself in normal vision', () => {
    expect(paint(red, { gamut: 'srgb', squint: false, vision: 'normal' })).toBe('#ff0000')
  })
  it('squints to the grey of the same value (CIELAB L*), not of OKLab L', () => {
    const hex = paint(red, { gamut: 'srgb', squint: true, vision: 'normal' })
    const [r, g, b] = grey(hex)
    expect(r).toBe(g); expect(g).toBe(b)
    expect(valueOf(rgbToOklch([r, g, b]))).toBeCloseTo(valueOf(red), 0)
    expect(hex).toBe('#7f7f7f')
  })
  it('simulates colour-vision deficiency: red and green come closer for protan', () => {
    const green: Oklch = rgbToOklch([0, 0.6, 0])
    const look = { gamut: 'srgb' as const, squint: false, vision: 'protan' as const }
    const a = rgbToOklch(grey(paint(red, look))), b = rgbToOklch(grey(paint(green, look)))
    const hueGap = (x: Oklch, y: Oklch) => Math.abs(((x.h - y.h + 540) % 360) - 180)
    expect(hueGap(a, b)).toBeLessThan(hueGap(red, green) / 3)
  })
})

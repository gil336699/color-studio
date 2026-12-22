import { describe, expect, it } from 'vitest'
import { fit, rgbToOklch, simulate, toHex, valueOf, type Oklch } from '../../engine'
import { INK_DARK, INK_LIGHT, inkOn, shownCss, shownInk, shownRgb } from './look'

const red: Oklch = { l: 0.63, c: 0.25, h: 29 }
const normal = { squint: false, vision: 'normal' } as const

describe('how the room shows a colour', () => {
  it('exactly, with no look on', () => {
    expect(shownRgb(red, normal, 'srgb')).toEqual(fit(red, 'srgb'))
    expect(shownCss(red, normal, 'srgb')).toBe(toHex(fit(red, 'srgb')))
  })
  it('in Display P3 when the screen has it', () => {
    const p3 = { l: 0.63, c: 0.27, h: 29 }
    expect(shownCss(p3, normal, 'p3')).toMatch(/^color\(display-p3 /)
    expect(shownRgb(p3, normal, 'p3')).toEqual(fit(p3, 'p3'))
  })
  it('squint: the grey of its value (CIELAB L*)', () => {
    const rgb = shownRgb(red, { squint: true, vision: 'normal' }, 'srgb')
    expect(rgb[0]).toBeCloseTo(rgb[1], 12)
    expect(rgb[1]).toBeCloseTo(rgb[2], 12)
    expect(valueOf(rgbToOklch(rgb))).toBeCloseTo(valueOf(red), 6)
    expect(shownCss(red, { squint: true, vision: 'normal' }, 'p3')).toMatch(/^#/)
  })
  it('See as: the engine simulation on sRGB', () => {
    const look = { squint: false, vision: 'deutan' } as const
    expect(shownRgb(red, look, 'p3')).toEqual(simulate(fit(red, 'srgb'), 'deutan'))
    expect(shownCss(red, look, 'p3')).toBe(toHex(simulate(fit(red, 'srgb'), 'deutan')))
  })
  it('squint wins over See as', () => {
    const both = shownRgb(red, { squint: true, vision: 'protan' }, 'srgb')
    expect(both).toEqual(shownRgb(red, { squint: true, vision: 'normal' }, 'srgb'))
  })
})

describe('ink', () => {
  it('dark over light colours, light over dark ones', () => {
    expect(inkOn([1, 1, 0.8], 'srgb')).toBe(INK_DARK)
    expect(inkOn([0.1, 0.1, 0.3], 'srgb')).toBe(INK_LIGHT)
    expect(shownInk({ l: 0.95, c: 0.02, h: 90 }, normal, 'srgb')).toBe(INK_DARK)
    expect(shownInk({ l: 0.3, c: 0.05, h: 264 }, normal, 'srgb')).toBe(INK_LIGHT)
  })
  it('picks the ink with more contrast, so mid colours get dark ink', () => {
    const grey = (v: number) => { const y = ((v + 16) / 116) ** 3; const e = y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055; return [e, e, e] as const }
    expect(inkOn(grey(62), 'srgb')).toBe(INK_DARK)
    expect(inkOn(grey(58), 'srgb')).toBe(INK_DARK)
    expect(inkOn(grey(42), 'srgb')).toBe(INK_LIGHT)
    // Terracotta, value about 58: white ink on it was 3.1 : 1.
    expect(inkOn([209 / 255, 115 / 255, 85 / 255], 'srgb')).toBe(INK_DARK)
  })
})

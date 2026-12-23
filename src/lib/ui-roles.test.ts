import { describe, expect, it } from 'vitest'
import { makeSwatch, parseHex, rgbToOklch, type Swatch } from '../engine'
import { AA, uiRoles } from './ui-roles'

const sw = (hex: string, role?: string): Swatch => makeSwatch(rgbToOklch(parseHex(hex)!, 'srgb'), 'srgb', hex, role)

describe('the interface card', () => {
  it('never puts text on a surface it cannot be read on', () => {
    // An invented animal's palette: black on indigo is about 2 : 1, so the card stays on the orange.
    const r = uiRoles([sw('#f08c00'), sw('#3b3aa0'), sw('#140c06')])!
    expect(r.surface.name).toBe('#f08c00')
    expect(r.ratio).toBeGreaterThanOrEqual(AA)
    expect(r.main.name).toBe('#3b3aa0')
  })
  it('uses the next lightest colour when the text reads on it, and measures the contrast there', () => {
    const r = uiRoles([sw('#ffffff'), sw('#b8c4d8'), sw('#c0392b'), sw('#101418')])!
    expect(r.surface.name).toBe('#b8c4d8')
    expect(r.ratio).toBeLessThan(uiRoles([sw('#ffffff'), sw('#101418')])!.ratio)
  })
  it('keeps named roles, and says so when their contrast is low', () => {
    const r = uiRoles([sw('#ffffff', 'Background'), sw('#3b3aa0', 'Surface'), sw('#101418', 'Text'), sw('#e63c37', 'Main')])!
    expect(r.surface.role).toBe('Surface')
    expect(r.ratio).toBeLessThan(AA)
  })
})

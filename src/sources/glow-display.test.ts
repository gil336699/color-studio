import { describe, expect, it } from 'vitest'
import { oklabToOklch, rgbToOklab } from '../engine'
import { blackbody, toXyz, xyzToLinear } from '../nature/spectral'
import { brightAt, keepHue, thingAt } from './glow'

const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
const hueOf = (lin: readonly number[]) => { const c = keepHue(lin); return oklabToOklch(rgbToOklab([enc(c[0]), enc(c[1]), enc(c[2])])) }
const bb = (T: number) => { const x = toXyz(blackbody(T)); return xyzToLinear([x[0] / x[1], 1, x[2] / x[1]], 'srgb') }

describe('glow display', () => {
  it('keeps a colour’s hue when it only needs dimming', () => {
    const lin = [1.15, 0.5, 0.15]
    const out = keepHue(lin)
    // The channel ratios survive: the colour is scaled, not shifted.
    expect(out[0]).toBeLessThan(1.15)
    expect(out[1] / out[0]).toBeCloseTo(0.5 / 1.15, 3)
    expect(out[2] / out[0]).toBeCloseTo(0.15 / 1.15, 3)
    expect(Math.max(...out)).toBeLessThanOrEqual(1)
  })

  it('a very bright orange glow runs toward yellow and white, never toward pink', () => {
    const c = bb(1900)
    const dim = hueOf(c.map((v) => v * 0.8)), bright = hueOf(c.map((v) => v * 4))
    // Pink would turn the hue down (toward red-magenta); yellow turns it up.
    expect(bright.h).toBeGreaterThan(dim.h)
    expect(bright.l).toBeGreaterThan(dim.l)
  })

  it('embers are much dimmer than a candle, and a star brighter', () => {
    const ly = (T: number) => Math.log(toXyz(blackbody(T))[1])
    const ref = ly(1900)
    expect(brightAt(ly(1150), ref)).toBeLessThan(0.5 * brightAt(ref, ref))
    expect(brightAt(ly(9500), ref)).toBeGreaterThan(brightAt(ref, ref))
  })

  it('shows coals, then a candle, then a filament, then a star as it heats', () => {
    expect([1100, 1900, 2700, 5800, 11000].map(thingAt)).toEqual(['coals', 'candle', 'filament', 'star', 'star'])
  })
})

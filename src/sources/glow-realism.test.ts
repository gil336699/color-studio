// The glows look as they do in the world: a candle's white-hot core, a star's darker, redder edge, no cut in the coals.
import { describe, expect, it } from 'vitest'
import { blackbody, toXyz, xyzToLinear } from '../nature/spectral'
import { FS, brightAt, keepHue, starFaceK } from './glow'

const bb = (T: number) => { const x = toXyz(blackbody(T)); return xyzToLinear([x[0] / x[1], 1, x[2] / x[1]], 'srgb') }
const ref = Math.log(toXyz(blackbody(1900))[1])
// The shader's glow(T, k): unit-luminance colour times the eye-adapted brightness times k.
const glow = (T: number, k: number) => { const y = Math.log(toXyz(blackbody(T))[1]); return bb(T).map((v) => v * brightAt(y, ref) * k) }
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!

describe('the candle', () => {
  it('its core (k 6) is white-hot: pale yellow-white, while the flame around it (k 2.4) stays yellow', () => {
    const core = keepHue(glow(1900, 6)), body = keepHue(glow(1900, 2.4))
    expect(core[0]).toBeGreaterThan(0.95)
    expect(core[1]).toBeGreaterThan(0.7)
    expect(core[2]).toBeGreaterThan(0.45)
    expect(body[2]).toBeLessThan(0.15)
    // The shader's keepHue does the same.
    expect(FS).toContain('1. - exp(-(c + .08 * smoothstep(4., 16., m) * m) * 1.2)')
    expect(FS).toContain('mix(2.4, .45, cool) + 3.6 * core')
  })
  it('has one blue cup at its base and a sharp edge about a pixel wide', () => {
    expect(FS).toContain('edge = min(.5, 1.5 * uPx / halfW)')
    expect(FS).not.toContain('smoothstep(.35, .9, dx) * (1. - smoothstep(.9, 1.1, dx))')
  })
})

describe('the star', () => {
  it('its face stays inside the screen’s range, so the edge shows darker and redder (limb darkening)', () => {
    for (const T of [4600, 6000, 9500, 12000]) {
      const k = starFaceK(T), u = 0.62 + (0.4 - 0.62) * Math.min(1, Math.max(0, (T - 5000) / 6000)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (T - 5000) / 6000)))
      const centre = keepHue(glow(T, k)), edge = keepHue(glow(T * 0.88, k * (1 - u * 0.85)))
      expect(Math.max(...centre)).toBeLessThan(0.97)
      expect(lum(edge)).toBeLessThan(0.75 * lum(centre))
      // Redder at the edge: blue falls more than red.
      expect(edge[2] / edge[0]).toBeLessThan(centre[2] / centre[0])
    }
    expect(FS).toContain('.95 / max(g0.r, max(g0.g, g0.b))')
  })
})

describe('the coals', () => {
  it('run on below the frame with no hard cut across the picture', () => {
    const coals = FS.slice(FS.indexOf('vec3 coals('), FS.indexOf('vec3 candle('))
    expect(coals.length).toBeGreaterThan(200)
    expect(coals).not.toMatch(/step\(\.2, p\.y\)/)
  })
})

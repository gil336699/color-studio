// The sky's new physics: the Sun's disc, its limb darkening and glare, tree crowns on the ridges, and valley mist.
import { describe, expect, it } from 'vitest'
import { AIR, CAM_H, HILLS, SUN_OMEGA, SUN_R, WL, crowns, glareSpread, hillLight, inscatter, limb, ridge, skyIrradiance, sunAtGround } from './sky-model'

const dir = (azDeg: number, elDeg: number): [number, number, number] => {
  const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]
}

describe('the Sun', () => {
  it('has its real size: 0.533° across, about 6.8e-5 steradians', () => {
    expect(SUN_R * 2).toBeCloseTo(0.533, 3)
    expect(SUN_OMEGA).toBeCloseTo(6.8e-5, 6)
  })
  it('limb darkening keeps the disc’s total light, dims the edge, and dims blue more than red', () => {
    for (const k of [0, 8, 15]) {
      let sum = 0
      const n = 2000
      for (let i = 0; i < n; i++) { const r = (i + 0.5) / n; sum += limb(r, k) * 2 * r / n }
      expect(sum).toBeCloseTo(1, 3)
      expect(limb(0.98, k)).toBeLessThan(limb(0, k))
    }
    expect(limb(0.95, 0) / limb(0, 0)).toBeLessThan(limb(0.95, 15) / limb(0, 15))
  })
  it('glare follows the CIE glare spread function and falls with angle', () => {
    expect(glareSpread(1)).toBeCloseTo(10 + 5 * 1.0256 + 0.05 * 1.0256 + 0.00125, 6)
    expect(glareSpread(10)).toBeCloseTo(0.01 + (0.05 + 0.005) * 1.0256 + 0.00125, 6)
    let last = Infinity
    for (const t of [0.3, 0.5, 1, 2, 5, 10, 30]) { const g = glareSpread(t); expect(g).toBeLessThan(last); last = g }
    expect(glareSpread(0.05)).toBe(glareSpread(SUN_R))
  })
})

describe('ridges', () => {
  it('tree crowns are between 0 and 1 high and vary along the ridge', () => {
    let lo = Infinity, hi = -Infinity
    for (let x = 0; x < 200; x += 0.037) { const c = crowns(x); lo = Math.min(lo, c); hi = Math.max(hi, c) }
    expect(lo).toBeGreaterThanOrEqual(0)
    expect(hi).toBeLessThanOrEqual(1)
    expect(hi - lo).toBeGreaterThan(0.5)
  })
  it('only the near ridges carry trees, and they make the skyline rougher', () => {
    expect(HILLS[0]!.crown).toBe(0)
    const rough = (k: number) => { let s = 0; for (let a = -30; a < 30; a += 0.05) s += Math.abs(ridge(k, a + 0.05, 7) - ridge(k, a, 7)); return s }
    expect(rough(3) / HILLS[3]!.amp).toBeGreaterThan(2 * rough(0) / HILLS[0]!.amp)
  })

  it('even the far ridges, with no trees, have fine detail along the skyline', () => {
    // Bending (second difference) at 0.1° steps: smooth hills alone bend about 1.2e-3°, with the fine detail about 6.6e-3°.
    const bend = (k: number) => { let s = 0, n = 0; for (let a = -40; a <= 40; a += 0.1) { s += Math.abs(ridge(k, a + 0.1, 2) - 2 * ridge(k, a, 2) + ridge(k, a - 0.1, 2)); n++ } return s / n }
    expect(bend(0)).toBeGreaterThan(4e-3)
  })
})

describe('valley mist', () => {
  it('brightens the air in front of a ridge far more than the sky overhead', () => {
    const s = dir(5, 3)
    const clear = { ...AIR, mist: 0 }, misty = { ...AIR, mist: 0.35 }
    const sumOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
    const toRidge = dir(10, -1.5)
    const sg = sunAtGround(s, clear).spectrum, se = skyIrradiance(s, clear)
    const ridgeGain = sumOf(hillLight(toRidge, s, misty, HILLS[2]!.d, sg, se)) / sumOf(hillLight(toRidge, s, clear, HILLS[2]!.d, sg, se))
    const zenithGain = sumOf(inscatter(dir(0, 89), s, misty).radiance) / sumOf(inscatter(dir(0, 89), s, clear).radiance)
    expect(ridgeGain).toBeGreaterThan(1.15)
    expect(zenithGain).toBeLessThan(1.05)
    expect(CAM_H).toBeGreaterThan(0)
    expect(WL.length).toBe(16)
  })
})

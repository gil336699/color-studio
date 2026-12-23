// The sky's new physics: the Sun's disc, its limb darkening and glare, tree crowns on the ridges, and valley mist.
import { describe, expect, it } from 'vitest'
import { AIR, CAM_H, CROWN_LIT, CROWN_MEAN, HORIZON_Y, SKY_DESATURATION, VALLEY_AZ, VFOV, azElOf, crownCover, crownTex, dirOf, rayOf, HILLS, SLOPE_MIN, SUN_OMEGA, SUN_R, WL, crowns, glareSpread, gradientColumn, hillLight, inscatter, limb, pixel, refraction, refractionSquash, ridge, skyIrradiance, skyShader, skyTone, slopeDist, sunAtGround, sunTone, sunWhite, toDisplayGamut, toXyz16 } from './sky-model'
import { pbrNeutral } from './spectral'
import { SPACES, oklabToOklch, xyzToOklab } from '../engine'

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

describe('slopeDist: the land comes toward you below each ridge', () => {
  it('is the ridge distance at the ridge, nearer lower down, never nearer than its floor', () => {
    for (const h of HILLS) {
      const r = 1.5
      expect(slopeDist(h.d, r, r)).toBeCloseTo(h.d, 9)
      let last: number = h.d
      for (let el = r - 0.5; el > -30; el -= 0.5) {
        const x = slopeDist(h.d, r, el)
        expect(x).toBeLessThanOrEqual(last + 1e-12)
        expect(x).toBeGreaterThanOrEqual(h.d * SLOPE_MIN - 1e-12)
        last = x
      }
      // Ten degrees below the ridge the land is about half as far.
      expect(slopeDist(h.d, r, r - 10) / h.d).toBeGreaterThan(0.35)
      expect(slopeDist(h.d, r, r - 10) / h.d).toBeLessThan(0.65)
    }
  })
  it('makes the near foreground less hazy toward the sun than one distance per layer did', () => {
    const s: [number, number, number] = [0, Math.sin((4 * Math.PI) / 180), Math.cos((4 * Math.PI) / 180)]
    const d: [number, number, number] = [0, Math.sin((-12 * Math.PI) / 180), Math.cos((-12 * Math.PI) / 180)]
    const k = HILLS.length - 1
    const near = inscatter(d, s, AIR, slopeDist(HILLS[k]!.d, -3, -12)).radiance.reduce((a, b) => a + b, 0)
    const flat = inscatter(d, s, AIR, HILLS[k]!.d).radiance.reduce((a, b) => a + b, 0)
    expect(near).toBeLessThan(flat * 0.6)
  })
  it('the shader uses the same slope for the light it draws', () => {
    expect(skyShader()).toMatch(/float x = slopeDist\(uHillD\[k\], rk, el\);\s*light\(d, x, L, T\);/)
  })
})

describe('gradientColumn: the sky gradient stays in the sky, beside the sun', () => {
  const W = 1280, H = 800
  const elAt = (x: number, y: number) => azElOf(rayOf((x / W) * 2 - 1, 1 - (y / H) * 2, W / H))
  it('starts near 39° up at the top of the view', () => {
    const [x] = gradientColumn(W / 2, W, H, 7)
    expect(elAt(x, 4)[1]).toBeGreaterThan(37)
    expect(elAt(x, 4)[1]).toBeLessThan(41)
  })
  it('steps at least 4° of view away from the sun, toward the middle', () => {
    for (const sx of [100, 640, 1180]) {
      const [x] = gradientColumn(sx, W, H, 7)
      expect(Math.abs(x - sx)).toBeGreaterThanOrEqual(4 * H / VFOV - 0.5)
      if (sx > W / 2) expect(x).toBeLessThan(sx)
      else expect(x).toBeGreaterThan(sx)
    }
  })
  it('ends just above the highest ridge in its column, never on a hill', () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const sx of [80, 400, 900, 1200]) {
        const [x, end] = gradientColumn(sx, W, H, seed)
        const [az, el] = elAt(x, end)
        let top = -90
        for (let k = 0; k < HILLS.length; k++) top = Math.max(top, ridge(k, az, seed))
        expect(el).toBeGreaterThan(top + 0.3)
        expect(el).toBeLessThan(top + 0.7)
        expect(end).toBeLessThan(((1 - HORIZON_Y) / 2) * H)
      }
    }
  })
})

const M = (m: unknown) => m as number[][]
const toRgb = M(SPACES.srgb.fromXyz), toXyz = M(SPACES.srgb.toXyz)
const mulM = (m: number[][], v: readonly number[]): [number, number, number] => [0, 1, 2].map((i) => m[i]![0]! * v[0]! + m[i]![1]! * v[1]! + m[i]![2]! * v[2]!) as [number, number, number]
const hueOf = (xyz: readonly number[]) => oklabToOklch(xyzToOklab([xyz[0]!, xyz[1]!, xyz[2]!])).h
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

describe('the setting Sun shows, on a visible ridge', () => {
  it('a valley in the ridges where the words and Now put the sun: at 0.6° its centre clears every ridge', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let top = -90
      for (let k = 0; k < HILLS.length; k++) for (let a = VALLEY_AZ - 0.3; a <= VALLEY_AZ + 0.3; a += 0.02) top = Math.max(top, ridge(k, a, seed))
      expect(top).toBeLessThan(0.6)
      // Away from the valley the far ridge still stands high.
      let far = -90
      for (let a = 25; a <= 45; a += 0.1) far = Math.max(far, ridge(0, a, seed))
      expect(far).toBeGreaterThan(1.5)
    }
  })
  it('refraction (Bennett): about 34.5′ on the horizon, and it flattens a low sun to about 0.8 of its width', () => {
    expect(refraction(0)).toBeGreaterThan(34)
    expect(refraction(0)).toBeLessThan(35)
    expect(refractionSquash(0)).toBeGreaterThan(0.75)
    expect(refractionSquash(0.6)).toBeGreaterThan(0.8)
    expect(refractionSquash(0.6)).toBeLessThan(0.9)
    expect(refractionSquash(30)).toBeGreaterThan(0.995)
    let last = 0
    for (const h of [0, 0.5, 1, 2, 5, 10, 30]) { const q = refractionSquash(h); expect(q).toBeGreaterThan(last); last = q }
    expect(skyShader()).toMatch(/dot\(d, u\) \/ uSquash/)
  })
  it('the Sun’s own light keeps its hue: a low sun is yellow-orange, a high sun white, and more light is never darker', () => {
    const sunset = sunAtGround(dirOf(VALLEY_AZ, 0.6), AIR).spectrum, noon = sunAtGround(dirOf(VALLEY_AZ, 45), AIR).spectrum
    const rgbOf = (sp: number[], m: number) => { const c = toDisplayGamut(toXyz16(sp), toRgb), k = m / Math.max(...c); return c.map((v) => v * k) as [number, number, number] }
    const low = sunTone(rgbOf(sunset, 1000), sunWhite(sunset)), high = sunTone(rgbOf(noon, 1000), sunWhite(noon))
    expect(low[0]).toBeGreaterThan(0.9)
    expect(low[2]).toBeLessThan(0.1)
    // Orange-yellow, not pale: green well under red.
    expect(low[1]).toBeGreaterThan(0.35)
    expect(low[1]).toBeLessThan(0.75)
    for (const v of high) expect(v).toBeGreaterThan(0.97)
    expect(sunWhite(sunset)).toBeLessThan(0.2)
    expect(sunWhite(noon)).toBe(1)
    for (const sp of [sunset, noon]) for (const w of [0, 0.5, 1]) {
      let last = [0, 0, 0]
      for (const m of [0.1, 0.5, 1, 3, 10, 100, 1000, 1e5]) {
        const t = sunTone(rgbOf(sp, m), w)
        t.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(last[i]! - 1e-12))
        last = t
      }
    }
    // Joined with the sky as light on film: never darker than either.
    const p = pixel([0.3, 0.32, 0.4], toXyz16(sunset).map((v) => v * 50) as [number, number, number], 1, toRgb, 0.1)
    const sky = pixel([0.3, 0.32, 0.4], [0, 0, 0], 1, toRgb, 0.1)
    p.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(sky[i]!))
  })
})

describe('the sky’s tone map', () => {
  it('brings a colour outside the screen’s gamut in at the same hue, where clipping would turn it', () => {
    const deep = toXyz16(WL.map((l) => Math.exp(-0.5 * ((l - 600) / 12) ** 2)))
    expect(Math.min(...mulM(toRgb, deep))).toBeLessThan(0)
    const inside = toDisplayGamut(deep, toRgb)
    for (const v of inside) expect(v).toBeGreaterThanOrEqual(0)
    expect(hueGap(hueOf(mulM(toXyz, inside)), hueOf(deep))).toBeLessThan(1.5)
    const clipped = mulM(toRgb, deep).map((v) => Math.max(0, v))
    expect(hueGap(hueOf(mulM(toXyz, clipped)), hueOf(deep))).toBeGreaterThan(3)
    // A colour already inside is left alone.
    const mid = mulM(toXyz, [0.2, 0.3, 0.5])
    toDisplayGamut(mid, toRgb).forEach((v, i) => expect(v).toBeCloseTo([0.2, 0.3, 0.5][i]!, 9))
  })
  it('keeps more of a bright sky’s colour than the stock PBR Neutral, and the shader uses the same amount', () => {
    const c: [number, number, number] = [0.55, 0.8, 1.6]
    const sat = (v: readonly number[]) => (Math.max(...v) - Math.min(...v)) / Math.max(...v)
    expect(sat(skyTone(c))).toBeGreaterThan(sat(pbrNeutral(c)) + 0.02)
    expect(skyShader()).toContain(`desaturation = ${SKY_DESATURATION.toFixed(3)}`)
  })
})

describe('tree crowns on the near hillsides', () => {
  const suns: [number, number][] = [[2, 0], [10, 45], [30, 90], [30, 0], [60, 135], [25, 180], [85, 30]]
  const sunVec = (el: number, az: number): [number, number, number] => { const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)] }
  it('keep the hillside’s light: both factors average about 1 for any sun, so the palette (which takes the average) stays true', () => {
    for (const [el, az] of suns) {
      const s = sunVec(el, az)
      let a = 0, b = 0, n = 0
      for (let y = -30; y < 0; y += 0.173) for (let x = -0.4; x < 0.4; x += 0.0023) { const t = crownTex(x, y, 33, s); a += t[0]; b += t[1]; n++ }
      expect(Math.abs(a / n - 1)).toBeLessThan(0.07)
      expect(Math.abs(b / n - 1)).toBeLessThan(0.03)
    }
  })
  it('the cover, sky view and sunlight table are what the crowns measure, and the shader uses the same', () => {
    let n = 0, cover = 0, top = 0
    const pts: [number, number, number, number][] = []
    for (let y = -30; y < 0; y += 0.173) for (let x = -0.4; x < 0.4; x += 0.0023) {
      n++; let c = 0
      for (const [al, ux, uy] of crownCover(x, y, 33)) { const w = al * (1 - c); c += w; top += (w * (1 + uy)) / 2; pts.push([w, ux, uy, Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))]) }
      cover += c
    }
    expect(cover / n).toBeCloseTo(CROWN_MEAN.mask, 2)
    expect(top / n).toBeCloseTo(CROWN_MEAN.sky, 2)
    for (const [i, j] of [[8, 0], [6, 2], [4, 3], [8, 5], [2, 4]] as const) {
      const z = -1 + i / 4, y = j / 5, r = z * z + y * y, s = r <= 1 ? [Math.sqrt(1 - r), y, z] : [0, y / Math.sqrt(r), z / Math.sqrt(r)]
      let lit = 0
      for (const p of pts) lit += p[0] * Math.max(0, p[1] * s[0]! + p[2] * s[1]! + p[3] * s[2]!)
      expect(Math.abs(lit / n - CROWN_LIT[j * 9 + i]!)).toBeLessThan(0.012)
    }
    const shader = skyShader()
    expect(shader).toContain(CROWN_LIT.map((v) => v.toFixed(4)).join(','))
    expect(shader).toContain(`mm = ${CROWN_MEAN.mask.toFixed(3)}, sky = ${CROWN_MEAN.sky.toFixed(4)}, bo = ${CROWN_MEAN.bounce.toFixed(3)}, gs = ${CROWN_MEAN.gapSky.toFixed(3)}`)
  })
  it('stay round on the screen far to the side: moving up within a crown does not slide across it', () => {
    let checked = 0
    for (let y = -20; y < 0; y += 0.37) for (const a of [0.45, -0.6]) {
      const p = crownCover(a, y, 33)[0], q = crownCover(a, y + 0.04, 33)[0]
      if (!p || !q || Math.abs(q[2] - p[2]) > 0.2) continue
      expect(Math.abs(q[1] - p[1])).toBeLessThan(1e-9)
      checked++
    }
    expect(checked).toBeGreaterThan(50)
  })
})

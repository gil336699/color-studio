import { describe, expect, it } from 'vitest'
import { bearing, leafSeason, sunPosition } from './sun-position'

describe('sunPosition (NOAA, after Meeus)', () => {
  it('matches the almanac at the J2000 epoch: declination −23.0°, equation of time about −3.2 minutes', () => {
    const p = sunPosition(new Date(Date.UTC(2000, 0, 1, 12)), 0, 0)
    expect(p.decl).toBeCloseTo(-23.03, 1)
    expect(p.eqTime).toBeGreaterThan(-3.6)
    expect(p.eqTime).toBeLessThan(-2.9)
  })
  it('peaks at 90° − |latitude − declination| in the south at noon, north of the Tropic', () => {
    const lat = 39.29, lon = -76.61 // Baltimore
    let best = { el: -90, az: 0, decl: 0 }
    const day = Date.UTC(2026, 5, 21)
    for (let m = 0; m < 1440; m++) {
      const p = sunPosition(new Date(day + m * 60000), lat, lon)
      if (p.el > best.el) best = p
    }
    expect(best.decl).toBeCloseTo(23.44, 1)
    expect(best.el).toBeCloseTo(90 - (lat - best.decl), 1)
    expect(best.az).toBeGreaterThan(178)
    expect(best.az).toBeLessThan(182)
  })
  it('rises in the east and sets in the west at an equinox; the southern noon sun is in the north', () => {
    // 20 March 2026: rising near azimuth 90°, setting near 270° at the equator.
    let rise = -1, set = -1, prev = -90
    const day = Date.UTC(2026, 2, 20)
    for (let m = 0; m < 1440; m++) {
      const p = sunPosition(new Date(day + m * 60000), 0, 0)
      if (prev < 0 && p.el >= 0) rise = p.az
      if (prev > 0 && p.el <= 0) set = p.az
      prev = p.el
    }
    expect(rise).toBeGreaterThan(89); expect(rise).toBeLessThan(91)
    expect(set).toBeGreaterThan(269); expect(set).toBeLessThan(271)
    // Sydney at local solar noon in January: the Sun stands in the north.
    let best = { el: -90, az: 0 }
    for (let m = 0; m < 1440; m++) { const p = sunPosition(new Date(Date.UTC(2026, 0, 10) + m * 60000), -33.87, 151.21); if (p.el > best.el) best = p }
    expect(Math.min(best.az, 360 - best.az)).toBeLessThan(3)
  })
  it('reaches solar noon later the farther west: about 4 minutes per degree of longitude', () => {
    const noonAt = (lon: number) => {
      let best = -90, at = 0
      for (let m = 0; m < 1440; m++) { const p = sunPosition(new Date(Date.UTC(2026, 5, 21) + m * 60000), 39.29, lon); if (p.el > best) { best = p.el; at = m } }
      return at
    }
    // Baltimore (76.61° W): 12:00 + 306 minutes, plus the equation of time (+1.7 minutes on 21 June), about 17:08 UTC.
    expect(noonAt(-76.61)).toBeGreaterThanOrEqual(17 * 60 + 5)
    expect(noonAt(-76.61)).toBeLessThanOrEqual(17 * 60 + 11)
    expect(noonAt(0)).toBeGreaterThanOrEqual(12 * 60)
    expect(noonAt(0)).toBeLessThanOrEqual(12 * 60 + 4)
  })
  it('names bearings', () => {
    expect(bearing(0)).toBe('north'); expect(bearing(225)).toBe('south-west'); expect(bearing(359)).toBe('north'); expect(bearing(-90)).toBe('west')
  })
})

describe('leafSeason', () => {
  const on = (y: number, mo: number, d: number) => new Date(Date.UTC(y, mo - 1, d, 12))
  it('is green in July, turning in October and bare in January at 42° north', () => {
    expect(leafSeason(on(2026, 7, 15), 42).season).toBe(0)
    // Peak colour in mid-October reads as autumn in the Leaf's words (0.55 to 0.9), not early autumn.
    const oct = leafSeason(on(2026, 10, 20), 42).season
    expect(oct).toBeGreaterThan(0.6); expect(oct).toBeLessThan(0.8)
    const jan = leafSeason(on(2026, 1, 15), 42)
    expect(jan.season).toBe(1); expect(jan.note).toMatch(/bare/)
  })
  it('turns earlier farther north, half a year later in the south, and stays green near the equator', () => {
    expect(leafSeason(on(2026, 10, 1), 55).season).toBeGreaterThan(leafSeason(on(2026, 10, 1), 38).season)
    const south = leafSeason(on(2026, 4, 20), -42).season
    expect(south).toBeGreaterThan(0.6); expect(south).toBeLessThan(0.8)
    expect(leafSeason(on(2026, 10, 20), 5)).toEqual({ season: 0, note: expect.stringMatching(/equator/) })
  })
})

import { describe, expect, it } from 'vitest'
import { placeFromZone } from './place'
import { weatherAir, weatherLine, weatherWords } from './weather'
import { ZONES, ZONE_ALIASES } from './zones'

describe('placeFromZone', () => {
  it('finds a zone’s city to 0.1°', () => {
    const p = placeFromZone('Asia/Taipei', -480, ZONES, ZONE_ALIASES)
    expect(p).toEqual({ lat: 25.1, lon: 121.5, label: 'near Taipei', from: 'zone' })
    expect(placeFromZone('America/New_York', 300, ZONES).label).toBe('near New York')
  })
  it('follows old names to the current zone', () => {
    expect(placeFromZone('Asia/Calcutta', -330, ZONES, ZONE_ALIASES).label).toBe('near Kolkata')
  })
  it('falls back to a longitude from the clock offset, and says the latitude is a guess', () => {
    const p = placeFromZone('Etc/Unknown', 300, ZONES, ZONE_ALIASES)
    expect(p.lon).toBe(-75)
    expect(p.from).toBe('offset')
    expect(p.label).toMatch(/latitude guessed/)
  })
  it('the table holds every zone with a valid place', () => {
    const all = Object.entries(ZONES)
    expect(all.length).toBeGreaterThan(400)
    for (const [, [la, lo]] of all) { expect(Math.abs(la)).toBeLessThanOrEqual(90); expect(Math.abs(lo)).toBeLessThanOrEqual(180) }
    for (const to of Object.values(ZONE_ALIASES)) expect(ZONES[to]).toBeDefined()
  })
})

describe('weather → air', () => {
  const w = (visKm: number, code = 0, rh = 60, cloud = 0) => ({ visKm, code, rh, cloud })
  it('is the model’s typical haze at 20 km, clearer when you see farther, hazier when you see less', () => {
    expect(weatherAir(w(20)).mie).toBeCloseTo(0.021, 6)
    expect(weatherAir(w(40)).mie).toBeLessThan(0.021)
    expect(weatherAir(w(5)).mie).toBeGreaterThan(0.05)
    expect(weatherAir(w(0.1)).mie).toBe(0.09)
  })
  it('fog makes valley mist; damp air a little', () => {
    expect(weatherAir(w(1, 45)).mist).toBe(0.6)
    expect(weatherAir(w(10, 0, 96)).mist).toBe(0.3)
    expect(weatherAir(w(10, 0, 50)).mist).toBe(0.03)
  })
  it('names the weather and says clouds are not drawn', () => {
    expect(weatherWords(3)).toBe('overcast'); expect(weatherWords(63)).toBe('rain'); expect(weatherWords(95)).toBe('a thunderstorm')
    expect(weatherLine(w(12, 3, 80, 90))).toMatch(/90 % cloudy there; clouds are not drawn yet/)
    expect(weatherLine(w(24, 0, 50, 5))).not.toMatch(/cloudy there/)
  })
})

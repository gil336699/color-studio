import { describe, expect, it } from 'vitest'
import { createRng } from '../../vendor/voronoi-studio/src/voronoi/random'
import { paintBox, pickStrategy, pigmentKit } from './pigments'
import { hexOklab } from './coat-path'
import { paletteScore } from './genome'

const L = (h: string) => hexOklab(h)[0]
const C = (h: string) => { const [, a, b] = hexOklab(h); return Math.hypot(a, b) }
const H = (h: string) => { const [, a, b] = hexOklab(h); return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }

describe('paintBox', () => {
  it('warning colours carry a near-black and a vivid colour', () => {
    for (let s = 1; s <= 40; s++) {
      const p = paintBox(createRng(s), 2, 'warning')
      expect(Math.min(...p.map(L))).toBeLessThan(0.26)
      expect(Math.max(...p.map(C))).toBeGreaterThan(0.11)
    }
  })
  it('a warm ladder keeps every colour within 60° of hue, stepping down in value', () => {
    for (let s = 1; s <= 40; s++) {
      const p = paintBox(createRng(s), 3, 'ladder')
      const hs = p.map(H)
      expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(60)
      expect(L(p[0]!)).toBeGreaterThan(L(p[1]!))
      expect(L(p[1]!)).toBeGreaterThan(L(p[2]!))
      expect(hs[0]!).toBeGreaterThan(hs[2]!) // lighter is yellower, as in all 8 measured warm palettes
    }
  })
  it('blue with a warm partner: a blue and a yellow or orange, far apart in hue', () => {
    for (let s = 1; s <= 40; s++) {
      const p = paintBox(createRng(s), 2, 'blue-warm')
      const hs = p.map(H).sort((a, b) => a - b)
      expect(hs[1]! - hs[0]!).toBeGreaterThan(100)
      expect(paletteScore(p)).toBeGreaterThanOrEqual(1) // a deep blue and a bright warm: the value step reads
    }
  })
  it('camouflage stays low in chroma', () => {
    for (let s = 1; s <= 40; s++) expect(Math.max(...paintBox(createRng(s), 3, 'camouflage').map(C))).toBeLessThan(0.06)
  })
  it('throws every way over many seeds, bold most often', () => {
    const n: Record<string, number> = {}
    const rng = createRng(5)
    for (let i = 0; i < 2000; i++) { const k = pickStrategy(rng); n[k] = (n[k] ?? 0) + 1 }
    expect(Object.keys(n).sort()).toEqual(['blue-warm', 'camouflage', 'ladder', 'warning'])
    expect(n.warning!).toBeGreaterThan(n.camouflage!)
  })
  it('almost always reads as a coat on the first draw', () => {
    let ok = 0
    for (let s = 1; s <= 300; s++) if (paletteScore(pigmentKit(createRng(s), s % 2 ? 2 : 3, 'spots')) >= 1) ok++
    expect(ok / 300).toBeGreaterThan(0.85)
  })
})

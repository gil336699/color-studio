import { describe, expect, it } from 'vitest'
import { MODELS, posOf } from './models'
import { rollUp, unroll, wallGrid, WIDE } from './unroll'
import { packed } from './cloud-math'
import { oklabToOklch, oklchToRgb } from '../../engine'

const colours = [[1, 0, 0], [0.2, 0.7, 0.4], [0.1, 0.1, 0.9], [0.9, 0.85, 0.2], [0.5, 0.45, 0.5]] as [number, number, number][]
describe('unrolling the solid', () => {
  it('starts exactly at the solid, and moves without a jump', () => {
    for (const m of MODELS) for (const c of colours) {
      const p = posOf(m.id, c); let last = unroll(p, 0); expect(last).toEqual(p)
      for (let f = 0.01; f <= 1.0001; f += 0.01) { const q = unroll(p, Math.min(1, f)); expect(Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]), `${m.id} ${f}`).toBeLessThan(0.2); last = q }
    }
  })
  it('keeps the height, puts the hue across, and rolls up again to the same colour', () => {
    for (const m of MODELS) for (const c of colours) {
      const p = posOf(m.id, c), q = unroll(p, 1), b = rollUp(q)!
      expect(q[1]).toBe(p[1]); expect(Math.abs(q[0])).toBeLessThanOrEqual(WIDE * Math.PI + 1e-2)
      for (let a = 0; a < 3; a++) expect(b[a], `${m.id}`).toBeCloseTo(p[a]!, 3)
    }
    expect(rollUp([WIDE * 4, 0, 0.2])).toBeNull(); expect(rollUp([0, 0, -0.1])).toBeNull()
  })
  it('the wall is on the solid’s edge in every model', () => {
    for (const m of MODELS) { const g = wallGrid(m.id, 24, 12); expect(g.pos.every(Number.isFinite)).toBe(true); expect(Math.max(...g.index)).toBeLessThan(g.pos.length / 3) }
  })
})
describe('the cloud', () => {
  it('packs colours so each has its nearest neighbour at one distance, all on screen', () => {
    const d = 0.06, p = packed(d)
    expect(p.length).toBeGreaterThan(200)
    for (const q of p.slice(0, 80)) { let m = 9; for (const r of p) if (r !== q) m = Math.min(m, Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2])); expect(m).toBeGreaterThan(d - 1e-9); expect(oklchToRgb(oklabToOklch(q)).every((v) => v > -1e-3 && v < 1.001)).toBe(true) }
  })
})

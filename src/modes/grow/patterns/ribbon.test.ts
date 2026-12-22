import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../../engine'
import { stoneShapes } from './pebbles'
import { brushProfile, ribbonPath } from './ribbon'

/** Every coordinate pair in a path, for bounding boxes. */
const coords = (d: string): [number, number][] => {
  const n = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number)
  const out: [number, number][] = []
  for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i]!, n[i + 1]!])
  return out
}

describe('brush strokes', () => {
  it('land a little narrow, hold near full width and lift off to a point', () => {
    const len = 400, w = 20
    const at = (t: number) => brushProfile(t, len, w, 0)
    expect(at(0)).toBeGreaterThan(0.4)
    expect(at(0)).toBeLessThan(0.6)
    expect(at(0.5)).toBeGreaterThan(0.88)
    expect(at(0.5)).toBeLessThan(1.12)
    expect(at(1)).toBeLessThan(0.15)
    // The lift-off is longer than the landing, as with a real brush.
    const reach = (from: number, step: number) => { let t = from; for (let i = 0; i < 500 && at(t) < 0.9; i++) t += step; return Math.abs(t - from) }
    expect(reach(1, -0.002)).toBeGreaterThan(reach(0, 0.002) * 1.8)
    // Mean width for a long stroke: most of the full width, so the width solve stays close to the spacing.
    let m = 0
    for (let i = 0; i <= 200; i++) m += at(i / 200) / 201
    expect(m).toBeGreaterThan(0.78)
    expect(m).toBeLessThan(0.97)
  })
})

describe('ribbons', () => {
  const xs = [0, 25, 50, 75, 100], ys = [0, 0, 0, 0, 0], ws = [10, 10, 10, 10, 10]
  it('round the ends they are asked to and cut the others straight across', () => {
    const both = coords(ribbonPath(xs, ys, ws, 0, 5, 3)).map((p) => p[0])
    const none = coords(ribbonPath(xs, ys, ws, 0, 5, 0)).map((p) => p[0])
    expect(Math.min(...both)).toBeLessThan(-5)
    expect(Math.max(...both)).toBeGreaterThan(105)
    expect(Math.min(...none)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...none)).toBeLessThanOrEqual(100)
  })
  it('follow the width given at each point', () => {
    const half = (d: string, x: number) => Math.max(...coords(d).filter((p) => Math.abs(p[0] - x) < 0.5).map((p) => Math.abs(p[1])))
    const d = ribbonPath(xs, ys, [16, 12, 8, 4, 1], 0, 5, 0)
    expect(half(d, 0)).toBeCloseTo(8, 1)
    expect(half(d, 100)).toBeCloseTo(0.5, 1)
  })
})

describe('stones', () => {
  const st = stoneShapes(40, mulberry32(41))
  it('each fit inside its circle and touch it, so the packing stays true', () => {
    for (const s of st) {
      // Control points of the smoothed outline lie on the polygon; the curve stays inside them.
      const r = coords(s.d).map((p) => Math.hypot(p[0], p[1]))
      expect(Math.max(...r)).toBeLessThanOrEqual(1.0001)
      expect(Math.max(...r)).toBeGreaterThan(0.999)
    }
  })
  it('are oval and irregular, not circles: their areas spread over about 0.75 to 0.97 of the circle', () => {
    const k = st.map((s) => s.k)
    expect(Math.min(...k)).toBeGreaterThan(0.6)
    expect(Math.max(...k)).toBeLessThan(0.98)
    expect(Math.max(...k) - Math.min(...k)).toBeGreaterThan(0.1)
  })
})

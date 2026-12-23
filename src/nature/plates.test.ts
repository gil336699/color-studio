import { describe, expect, it } from 'vitest'
import { plates } from './plates'

const W = 90, H = 60
const at = (f: Float32Array, x: number, y: number, c: number) => f[((((y % H) + H) % H) * W + (((x % W) + W) % W)) * 4 + c]!

describe('plates', () => {
  const p = plates(W, H, { count: 12, relax: 3, spread: 0, seed: 7 })
  it('makes the plates asked for, and the same ones for the same seed', () => {
    expect(p.seeds.length / 2).toBe(12)
    const q = plates(W, H, { count: 12, relax: 3, spread: 0, seed: 7 })
    expect(Array.from(q.field.slice(0, 400))).toEqual(Array.from(p.field.slice(0, 400)))
  })
  it('each plate has one id, and there are as many ids as plates', () => {
    const ids = new Set<number>()
    for (let i = 0; i < W * H; i++) ids.add(p.field[i * 4 + 1]!)
    expect(ids.size).toBe(12)
  })
  it('the edge distance is about 0 on a wall and grows inside', () => {
    let walls = 0, max = 0
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const id = at(p.field, x, y, 1)
      const d = at(p.field, x, y, 0)
      max = Math.max(max, d)
      // Next to a cell of another plate, the wall is within a cell.
      if (at(p.field, x + 1, y, 1) !== id) { walls++; expect(d).toBeLessThan(1.01) }
    }
    expect(walls).toBeGreaterThan(20)
    expect(max).toBeGreaterThan(4)
  })
  it('wraps round: plates run on across the edge of the coat', () => {
    // Cells either side of the wrap belong to the same plate as often as neighbours inside do.
    let same = 0
    for (let y = 0; y < H; y++) if (at(p.field, W - 1, y, 1) === at(p.field, 0, y, 1)) same++
    expect(same / H).toBeGreaterThan(0.6)
  })
  it('the edge direction is a unit vector along the wall', () => {
    for (let i = 0; i < W * H; i += 37) expect(Math.hypot(p.field[i * 4 + 2]!, p.field[i * 4 + 3]!)).toBeCloseTo(1, 5)
  })
  it('…and really along it: a step that way keeps the distance to the wall, a step across changes it', () => {
    let along = 0, across = 0, n = 0
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const d = at(p.field, x, y, 0), dx = at(p.field, x, y, 2), dy = at(p.field, x, y, 3)
      if (d < 2 || d > 4) continue
      const to = (ax: number, ay: number) => Math.abs(at(p.field, x + Math.round(ax * 2), y + Math.round(ay * 2), 0) - d)
      along += to(dx, dy); across += to(-dy, dx); n++
    }
    expect(n).toBeGreaterThan(50)
    expect(along / n).toBeLessThan(across / n / 2)
  })
  it('relaxing evens the plate sizes; spread makes them differ', () => {
    const sizes = (q: ReturnType<typeof plates>) => {
      const m = new Map<number, number>()
      for (let i = 0; i < W * H; i++) m.set(q.field[i * 4 + 1]!, (m.get(q.field[i * 4 + 1]!) ?? 0) + 1)
      const v = [...m.values()]
      const mean = v.reduce((a, b) => a + b, 0) / v.length
      return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean
    }
    const raw = sizes(plates(W, H, { count: 12, relax: 0, spread: 0, seed: 3 }))
    const even = sizes(plates(W, H, { count: 12, relax: 4, spread: 0, seed: 3 }))
    const spread = sizes(plates(W, H, { count: 12, relax: 4, spread: 1, seed: 3 }))
    expect(even).toBeLessThan(raw)
    expect(spread).toBeGreaterThan(even)
  })
  it('finds the same nearest plates with buckets as by looking at every plate', () => {
    // 400 × 240 with 300 plates uses buckets; check every 7th cell of the field against a full search of the seeds.
    const w = 400, h = 240
    const p = plates(w, h, { count: 300, relax: 2, spread: 0.8, seed: 3 })
    const n = p.weights.length
    const wrap = (d: number, s: number) => d - s * Math.round(d / s)
    let bad = 0, checked = 0
    for (let c = 0; c < w * h; c += 7) {
      const x = (c % w) + 0.5, y = Math.floor(c / w) + 0.5
      let i = -1, j = -1, d1 = Infinity, d2 = Infinity
      for (let q = 0; q < n; q++) {
        const dx = wrap(p.seeds[q * 2]! - x, w), dy = wrap(p.seeds[q * 2 + 1]! - y, h)
        const d = dx * dx + dy * dy - p.weights[q]!
        if (d < d1) { d2 = d1; j = i; d1 = d; i = q } else if (d < d2) { d2 = d; j = q }
      }
      const ax = x + wrap(p.seeds[i * 2]! - x, w), ay = y + wrap(p.seeds[i * 2 + 1]! - y, h)
      const bx = x + wrap(p.seeds[j * 2]! - x, w), by = y + wrap(p.seeds[j * 2 + 1]! - y, h)
      const len = Math.hypot(bx - ax, by - ay) || 1
      const edge = Math.max(0, (d2 - d1) / (2 * len))
      checked++
      if (Math.abs(p.field[c * 4]! - edge) > 1e-3) bad++
    }
    expect(checked).toBeGreaterThan(10000)
    expect(bad).toBe(0)
  })
})

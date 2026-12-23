import { describe, expect, it } from 'vitest'
import { Flock, NEIGHBOURS, type V3 } from './flock'

const centroid = (f: Flock): V3 => {
  const c: V3 = [0, 0, 0]
  for (let i = 0; i < f.n; i++) for (let k = 0; k < 3; k++) c[k] += f.pos[i * 3 + k]! / f.n
  return c
}
const angleFrom = (f: Flock, d: V3) => {
  let a = 0
  for (let i = 0; i < f.n; i++) {
    const x = f.pos[i * 3]!, y = f.pos[i * 3 + 1]!, z = f.pos[i * 3 + 2]!, r = Math.hypot(x, y, z)
    a += Math.acos(Math.min(1, (x * d[0] + y * d[1] + z * d[2]) / r))
  }
  return a / f.n
}

describe('flock', () => {
  it('picks starlings at dusk and dawn, gulls by day, none at night', () => {
    expect(Flock.kindFor(25)).toBe('passing')
    expect(Flock.kindFor(3)).toBe('murmuration')
    expect(Flock.kindFor(-3)).toBe('murmuration')
    expect(Flock.kindFor(-8)).toBe('none')
  })

  it('a murmuration with random headings lines up, and stays together near its roost', () => {
    const f = new Flock(3)
    f.set('murmuration', 0)
    // Scramble every heading: the alignment rule alone has to bring them back into order.
    let s = 1
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    for (let i = 0; i < f.n; i++) { const a = rnd() * Math.PI * 2, e = (rnd() - 0.5) * 2; f.vel.set([Math.cos(a) * 12, e * 6, Math.sin(a) * 12], i * 3) }
    expect(f.order()).toBeLessThan(0.2)
    // Within 4 s each bird flies the way its neighbours do. The pull toward neighbours lines the flock up too, but
    // slowly: without the alignment rule this is about 0.5.
    for (let t = 0; t < 120; t++) f.step(1 / 30)
    let match = 0, pairs = 0
    for (let i = 0; i < f.n; i++) for (let k = 0; k < NEIGHBOURS; k++) {
      const j = f.nbr[i * NEIGHBOURS + k]!
      if (j < 0) continue
      const v = (b: number): V3 => [f.vel[b * 3]!, f.vel[b * 3 + 1]!, f.vel[b * 3 + 2]!], p = v(i), q = v(j)
      match += (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / (Math.hypot(...p) * Math.hypot(...q)); pairs++
    }
    expect(match / pairs).toBeGreaterThan(0.85)
    for (let t = 0; t < 240; t++) f.step(1 / 30)
    expect(f.order()).toBeGreaterThan(0.6)
    for (let t = 0; t < 480; t++) f.step(1 / 30)
    const c = centroid(f)
    const r = Math.hypot(...c)
    expect(r).toBeGreaterThan(300)
    expect(r).toBeLessThan(900)
    let far = 0
    for (let i = 0; i < f.n; i++) far = Math.max(far, Math.hypot(f.pos[i * 3]! - c[0], f.pos[i * 3 + 1]! - c[1], f.pos[i * 3 + 2]! - c[2]))
    expect(far).toBeLessThan(260)
  })

  it('appears as a cloud that thins out toward its edge, not a box of birds', () => {
    // How far each bird's seventh neighbour is: much farther at the edge of a cloud than in its middle, about the same
    // everywhere in an evenly filled box.
    const thinning = (f: Flock) => {
      const far: number[] = []
      for (let i = 0; i < f.n; i++) {
        const d: number[] = []
        for (let j = 0; j < f.n; j++) if (j !== i) d.push(Math.hypot(f.pos[i * 3]! - f.pos[j * 3]!, f.pos[i * 3 + 1]! - f.pos[j * 3 + 1]!, f.pos[i * 3 + 2]! - f.pos[j * 3 + 2]!))
        far.push(d.sort((a, b) => a - b)[6]!)
      }
      far.sort((a, b) => a - b)
      return far[Math.floor(f.n * 0.9)]! / far[Math.floor(f.n * 0.1)]!
    }
    const got = [1, 2, 3, 4, 5, 6].map((seed) => { const f = new Flock(seed); f.set('murmuration', 0); return thinning(f) })
    expect(Math.min(...got)).toBeGreaterThan(1.8)
  })

  it('roosts inside the picture on a phone held upright, on either side of the sun', () => {
    for (const halfView of [15, 18, 43]) for (const sunAz of [-14, -5, 0, 5, 14]) {
      const f = new Flock(2)
      f.set('murmuration', sunAz, halfView)
      let inside = 0
      for (let i = 0; i < f.n; i++) if (Math.abs(Math.atan2(f.pos[i * 3]!, f.pos[i * 3 + 2]!) * 180 / Math.PI) < halfView) inside++
      expect(inside / f.n, `view ±${halfView}°, sun ${sunAz}°`).toBeGreaterThan(0.9)
    }
  })

  it('each bird follows exactly its seven nearest neighbours', () => {
    const f = new Flock(5)
    f.set('murmuration', 0)
    for (let t = 0; t < 30; t++) f.step(1 / 30)
    // nbr is filled from the positions at the start of the step: freeze those, then step once more.
    const before = Float32Array.from(f.pos)
    f.step(1 / 30)
    for (let i = 0; i < f.n; i++) {
      const got = Array.from(f.nbr.subarray(i * NEIGHBOURS, (i + 1) * NEIGHBOURS))
      const d = (j: number) => Math.hypot(before[j * 3]! - before[i * 3]!, before[j * 3 + 1]! - before[i * 3 + 1]!, before[j * 3 + 2]! - before[i * 3 + 2]!)
      const want = Array.from({ length: f.n }, (_, j) => j).filter((j) => j !== i).sort((a, b) => d(a) - d(b)).slice(0, NEIGHBOURS)
      expect(new Set(got)).toEqual(new Set(want))
    }
  })

  it('gulls cross the view, leave, and the sky stays empty for a while', () => {
    const f = new Flock(9)
    f.set('passing', 0)
    let t = 0
    while (f.n === 0 && t < 10) { f.step(1 / 30); t += 1 / 30 }
    expect(f.n).toBe(7)
    const az0 = Math.atan2(centroid(f)[0], centroid(f)[2])
    while (f.n > 0 && t < 90) { f.step(1 / 30); t += 1 / 30 }
    expect(f.n).toBe(0)
    // They ended on the other side: the last centroid is unknown once they are gone, but the start was off to one side.
    expect(Math.abs(az0)).toBeGreaterThan(0.7)
    for (let k = 0; k < 300; k++) f.step(1 / 30) // 10 s: the next group waits at least 14 s
    expect(f.n).toBe(0)
  })

  it('birds near the pointer dart away from it', () => {
    const a = new Flock(11), b = new Flock(11)
    a.set('murmuration', 0); b.set('murmuration', 0)
    for (let t = 0; t < 60; t++) { a.step(1 / 30); b.step(1 / 30) }
    const c = centroid(a), r = Math.hypot(...c)
    const dir: V3 = [c[0] / r, c[1] / r, c[2] / r]
    for (let t = 0; t < 30; t++) { a.step(1 / 30, { dir, reach: 0.12 }); b.step(1 / 30) }
    expect(angleFrom(a, dir)).toBeGreaterThan(angleFrom(b, dir) * 1.2)
  })
  it('the grid search stays exact when birds are far apart (a few gulls, a flock spread wide)', () => {
    for (const seed of [1, 2, 3]) {
      const f = new Flock(seed)
      f.set('murmuration', 0)
      // Spread the flock over kilometres: the grid must grow its cells and still find the true nearest seven.
      for (let i = 0; i < f.n; i++) { f.pos[i * 3] = (f.pos[i * 3]! - 100) * (i % 3 === 0 ? 40 : 1); f.pos[i * 3 + 1] = f.pos[i * 3 + 1]! * (i % 5 === 0 ? 30 : 1) }
      const before = Float32Array.from(f.pos)
      f.step(1 / 30)
      for (let i = 0; i < f.n; i += 7) {
        const got = Array.from(f.nbr.subarray(i * NEIGHBOURS, (i + 1) * NEIGHBOURS))
        const d = (j: number) => Math.hypot(before[j * 3]! - before[i * 3]!, before[j * 3 + 1]! - before[i * 3 + 1]!, before[j * 3 + 2]! - before[i * 3 + 2]!)
        const want = Array.from({ length: f.n }, (_, j) => j).filter((j) => j !== i).sort((a, b) => d(a) - d(b)).slice(0, NEIGHBOURS)
        expect(got.map(d).sort((a, b) => a - b)).toEqual(want.map(d).sort((a, b) => a - b))
      }
    }
  })
})

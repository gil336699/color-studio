import { describe, expect, it } from 'vitest'
import { fit, project, spread, type View } from './camera'
import { gridFor, readPixels, type Pixels } from './pixels'
import { lineOf, pairsOf, percent } from './say'
import { frameOf, stopOf, STOPS } from './stops'

type Rgb = readonly [number, number, number]
/** A made-up picture: `paint` gives each spot its colour, or null for a clear one. */
function made(w: number, h: number, paint: (x: number, y: number) => Rgb | null): Pixels {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = paint(x, y); if (c) d.set([...c, 255], (y * w + x) * 4) }
  const p = readPixels(d, w, h)
  if (!p) throw new Error('empty')
  return p
}
const SAND: Rgb = [236, 224, 196], SEA: Rgb = [39, 66, 97], BOAT: Rgb = [230, 150, 100]
/** Sand above, sea below, and one small orange boat: 8 x 6 of 120 x 80 spots, 0.5 %. */
const beach = made(120, 80, (x, y) => (x >= 50 && x < 58 && y >= 50 && y < 56 ? BOAT : y < 48 ? SAND : SEA))

describe('reading a picture', () => {
  it('keeps every pixel once, in one colour group, light to dark', () => {
    expect(beach.n).toBe(9600)
    expect(beach.members.reduce((a, m) => a + m.length, 0)).toBe(9600)
    expect(beach.colours.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1, 9)
    const v = beach.colours.map((c) => c.value)
    expect(v).toEqual([...v].sort((a, b) => b - a))
    for (const m of beach.members) for (let i = 1; i < m.length; i++) expect(beach.value[m[i] ?? 0] ?? 0).toBeLessThanOrEqual((beach.value[m[i - 1] ?? 0] ?? 0) + 1e-6)
  })
  it('finds a small vivid colour that the main ones hide', () => {
    // Many blues and sands fill the six main colours; the orange specks then have none of their own.
    const busy = made(160, 100, (x, y) => (x >= 70 && x < 82 && y >= 60 && y < 68 ? [214, 160, 128] : y < 50 ? [240 - (x % 16) * 5, 228 - (x % 16) * 5, 200 - (x % 16) * 5] : [30 + (x % 20) * 5, 60 + (x % 20) * 5, 95 + (x % 20) * 5]))
    const boat = busy.colours.find((c) => c.lch.h > 30 && c.lch.h < 75 && c.lch.c > 0.05)
    expect(boat?.share).toBeCloseTo(0.006, 3)
  })
  it('finds a tiny colour when it is far from all the others', () => {
    // A red dot of 0.2 % in a green picture.
    const wood = made(200, 150, (x, y) => (Math.hypot(x - 120, y - 60) < 4.4 ? [210, 40, 50] : [30 + (x % 40), 90 + (x % 40) * 2, 35 + (x % 40)]))
    const dot = wood.colours.find((c) => c.accent)
    expect(dot?.lch.h).toBeGreaterThan(10); expect(dot?.lch.h).toBeLessThan(35); expect(dot?.share).toBeCloseTo(0.002, 3)
  })
  it('never shows a colour that is not there: crayon dots stay apart', () => {
    // A child's page: white, with six dots of 0.35 % each.
    const dots: Rgb[] = [[230, 40, 50], [250, 150, 30], [250, 220, 40], [60, 170, 70], [40, 90, 210], [150, 60, 180]]
    const page = made(300, 200, (x, y) => dots.find((_, i) => Math.hypot(x - 30 - i * 46, y - 100) < 8.2) ?? [252, 252, 250])
    expect(page.colours).toHaveLength(7)
    for (const c of page.colours) { const p = [1, 3, 5].map((k) => parseInt(c.hex.slice(k, k + 2), 16)); expect(Math.min(...[...dots, [252, 252, 250]].map((d) => Math.hypot(...d.map((v, k) => v - (p[k] ?? 0))))), c.name).toBeLessThan(4) }
  })
  it('makes no accent of scattered specks, and none of greys', () => {
    // One spot in 500, each in another colour.
    const specks = made(150, 100, (x, y) => { const i = y * 150 + x; return i % 500 === 7 ? ([[200, 40, 40], [40, 180, 60], [60, 70, 220], [220, 200, 40], [200, 60, 200], [40, 190, 200]] as const)[(i / 500 | 0) % 6] ?? SAND : [180 + (x % 12), 178 + (x % 12), 172 + (x % 12)] })
    expect(specks.colours.filter((c) => c.accent)).toHaveLength(0)
    const grey = made(60, 60, (x, y) => { const v = 40 + ((x * 3 + y) % 200); return [v, v, v] })
    expect(grey.colours.filter((c) => c.accent)).toHaveLength(0)
  })
  it('leaves clear pixels out, and says so when there are only clear ones', () => {
    const ring = made(40, 40, (x, y) => (Math.hypot(x - 20, y - 20) < 12 ? SEA : null))
    expect(ring.n).toBeGreaterThan(400); expect(ring.n).toBeLessThan(500)
    expect(readPixels(new Uint8ClampedArray(400), 10, 10)).toBeNull()
  })
  it('reads one pixel, one line and one flat colour', () => {
    for (const [w, h] of [[1, 1], [50, 1], [1, 50], [30, 20]] as const) {
      const p = made(w, h, () => SEA)
      expect(p.colours).toHaveLength(1)
      for (const s of STOPS) { const at = stopOf(s.id, p); expect(at.pos.every(Number.isFinite), `${w}x${h} ${s.id}`).toBe(true); expect(at.dot).toBeGreaterThan(0) }
    }
  })
  it('takes about as many pixels from any large picture, and all of a small one', () => {
    for (const [w, h] of [[4000, 3000], [3000, 4000], [9000, 600]] as const) { const g = gridFor(w, h); expect(g.w * g.h).toBeGreaterThan(100_000); expect(g.w * g.h).toBeLessThan(114_000) }
    expect(gridFor(200, 100)).toEqual({ w: 200, h: 100 })
  })
})

describe('the stops', () => {
  const all = [false, true].flatMap((tall) => STOPS.map((s) => [s.id, tall, stopOf(s.id, beach, tall)] as const))
  it('move every pixel, and put no two in one place', () => {
    for (const [id, tall, s] of all) {
      expect(s.pos).toHaveLength(beach.n * 3)
      const seen = new Set<string>()
      for (let i = 0; i < beach.n; i++) seen.add([0, 1, 2].map((k) => (s.pos[i * 3 + k] ?? NaN).toFixed(5)).join())
      expect(seen.size, `${id} ${tall}`).toBe(beach.n)
    }
  })
  it('stay in their box', () => {
    for (const [id, tall, s] of all) {
      if (id === 'relate') continue
      let x = 0, y = 0
      for (let i = 0; i < beach.n; i++) { x = Math.max(x, Math.abs(s.pos[i * 3] ?? 0)); y = Math.max(y, Math.abs(s.pos[i * 3 + 1] ?? 0)) }
      expect(x * 2, `${id} ${tall}`).toBeLessThanOrEqual(s.box.w + 1e-6); expect(y * 2, `${id} ${tall}`).toBeLessThanOrEqual(s.box.h + 1e-6)
    }
  })
  it('Sort keeps each column its own pixels, light above dark', () => {
    const s = stopOf('sort', beach), { cell, W } = frameOf(beach), cols = new Map<number, { y: number; v: number }[]>()
    beach.at.forEach((g, i) => {
      const x = Math.floor(((s.pos[i * 3] ?? 0) + W / 2) / cell)
      expect(x).toBe(g % beach.w)
      cols.set(x, [...(cols.get(x) ?? []), { y: s.pos[i * 3 + 1] ?? 0, v: beach.value[i] ?? 0 }])
    })
    for (const c of cols.values()) { c.sort((a, b) => b.y - a.y); for (let i = 1; i < c.length; i++) expect(c[i]?.v ?? 0).toBeLessThanOrEqual((c[i - 1]?.v ?? 0) + 1e-6) }
  })
  it('Tidy is as wide, and Measure as tall, as the share', () => {
    const t = stopOf('tidy', beach), { W } = frameOf(beach)
    beach.colours.forEach((c, g) => expect((t.wide[g] ?? 0) / W).toBeCloseTo(c.share, 6))
    const m = stopOf('measure', beach), size = beach.members.map((l) => { let lo = Infinity, hi = -Infinity; l.forEach((i) => { const y = m.pos[i * 3 + 1] ?? 0; lo = Math.min(lo, y); hi = Math.max(hi, y) }); return hi - lo + m.dot / 1.06 })
    const sum = size.reduce((a, b) => a + b, 0), row = m.dot / 1.06 / sum
    beach.colours.forEach((c, g) => expect(Math.abs((size[g] ?? 0) / sum - c.share)).toBeLessThan(row * 1.5))
  })
  it('Relate has room for the most vivid colours a screen can show, however it is turned', () => {
    const neon = made(60, 20, (x) => ([[255, 0, 255], [0, 255, 0], [0, 0, 255]] as const)[Math.floor(x / 20)] ?? SEA), s = stopOf('relate', neon)
    for (let i = 0; i < neon.n; i++) expect(2 * Math.hypot(s.pos[i * 3] ?? 0, s.pos[i * 3 + 2] ?? 0)).toBeLessThanOrEqual(s.box.w)
  })
  it('Relate puts light above dark and each hue on its side', () => {
    const s = stopOf('relate', beach), at = (name: Rgb) => { const g = beach.colours.reduce((b, c, i) => (Math.abs(c.value - made(1, 1, () => name).colours[0]!.value) < Math.abs((beach.colours[b]?.value ?? 0) - made(1, 1, () => name).colours[0]!.value) ? i : b), 0); return s.at[g] ?? [0, 0, 0] }
    expect(at(SAND)[1]).toBeGreaterThan(at(SEA)[1]); expect(at(BOAT)[0]).toBeGreaterThan(0.1); expect(at(SEA)[2]).toBeGreaterThan(0.1)
  })
})

describe('the camera', () => {
  const v: View = { scale: 100, x: 400, y: 300, rot: 0.6, tilt: 0.3 }
  it('does not turn a flat stop, and keeps the middle in the middle', () => {
    expect(project([1, 1, 0], v, 0)).toEqual([500, 200, 0])
    expect(project([0, 0, 0], v, 1)).toEqual([400, 300, 0])
  })
  it('turns without stretching: a quarter turn brings the side to the front', () => {
    const q = project([1, 0, 0], { ...v, rot: Math.PI / 2, tilt: 0 }, 1)
    expect(q[0]).toBeCloseTo(400, 6); expect(q[2]).toBeCloseTo(1, 6)
  })
  it('fits a box into any room', () => { expect(fit({ w: 2, h: 1 }, { x: 0, y: 0, w: 300, h: 400 })).toBe(150); expect(fit({ w: 1, h: 2 }, { x: 0, y: 0, w: 300, h: 400 })).toBe(200) })
  it('spreads labels apart inside the room, and keeps their order', () => {
    const ys = spread([100, 101, 102, 395], 30, 20, 400)
    expect(ys).toEqual([...ys].sort((a, b) => a - b)); for (let i = 1; i < ys.length; i++) expect((ys[i] ?? 0) - (ys[i - 1] ?? 0)).toBeGreaterThanOrEqual(30 - 1e-9)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(20); expect(Math.max(...ys)).toBeLessThanOrEqual(400)
  })
})

describe('the lines', () => {
  it('never say 0 % for a colour that is there', () => { expect(percent(0.0004)).toBe('under 0.1 %'); expect(percent(0.001)).toBe('0.1 %'); expect(percent(0.997)).toBe('over 99 %'); expect(percent(1)).toBe('100 %'); expect(percent(0.006)).toBe('0.6 %'); expect(percent(0.0996)).toBe('10 %'); expect(percent(0.39)).toBe('39 %'); expect(percent(0.08)).toBe('8 %') })
  it('name the widest band and count the pixels', () => {
    const big = beach.colours.reduce((a, b) => (b.share > a.share ? b : a))
    expect(lineOf('picture', beach).head).toBe('9,600 dots.')
    expect(lineOf('tidy', beach).rest).toContain(big.name)
    expect(lineOf('measure', beach).head).toBe(`${big.name} takes ${percent(big.share)}.`)
  })
  it('compare hues only between colours that have one', () => {
    const grey = made(60, 40, (x) => { const v = 40 + x * 3; return [v, v, v] })
    expect(pairsOf(grey.colours).far).toBeNull()
    expect(lineOf('relate', grey).rest).toContain('hues are weak')
    const p = pairsOf(beach.colours), [a, b] = p.far ?? [0, 0]
    expect(p.gap).toBeGreaterThan(100); expect(a).not.toBe(b)
  })
  it('do not give black a hue, nor rank colours that are equal', () => {
    const night = made(60, 40, (x) => (x < 40 ? [3, 23, 41] : [230, 170, 60]))
    expect(pairsOf(night.colours).far).toBeNull(); expect(lineOf('relate', night).rest).toContain('Only one')
    const flag = made(60, 60, (_, y) => ([[228, 3, 3], [255, 140, 0], [255, 237, 0], [0, 128, 38], [0, 76, 255], [115, 41, 130]] as const)[Math.floor(y / 10)] ?? SEA)
    expect(lineOf('tidy', flag).rest).toBe('The widest bands are about equal.'); expect(lineOf('measure', flag).head).toBe('The tallest are about equal.')
  })
  it('say "the most vivid" only when it is clear', () => {
    const near = made(60, 60, (x, y) => (y < 40 ? SAND : x < 40 ? [39, 66, 97] : [224, 184, 151]))
    expect(lineOf('measure', near).rest).not.toContain('vivid'); expect(lineOf('measure', beach).rest).toMatch(/most vivid, takes 0\.5 %/)
  })
  it('call hues neighbours when they are', () => {
    const wood = made(80, 60, (x) => [30 + (x >> 1), 90 + x, 35 + (x >> 1)])
    expect(lineOf('relate', wood).rest).toMatch(/^Its main hues are neighbours, within \d+° of each other\.$/)
  })
  it('have something true to say about one flat colour', () => {
    const flat = made(20, 20, () => SEA)
    for (const s of STOPS) { const l = lineOf(s.id, flat); expect(l.head.length + l.rest.length, s.id).toBeGreaterThan(10); expect(`${l.head}${l.rest}`).not.toMatch(/undefined|NaN/) }
    expect(lineOf('sort', flat).head).toBe('All one value.')
  })
})

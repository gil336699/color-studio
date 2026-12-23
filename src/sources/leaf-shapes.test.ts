import { describe, expect, it } from 'vitest'
import { contains, FORMS, leafForm, ribbon, type Pt } from './leaf-shapes'

const seeded = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } }
const area = (p: readonly Pt[]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j]![0] + p[i]![0]) * (p[j]![1] - p[i]![1]); return Math.abs(a / 2) }
function hull(pts: readonly Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Pt[]) => { const h: Pt[] = []; for (const q of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q) } return h.slice(0, -1) }
  return [...half(p), ...half([...p].reverse())]
}
/** Share of the convex hull the leaf fills: near 1 for an entire leaf, low for deeply cut lobes. */
const solidity = (o: readonly Pt[]) => area(o) / area(hull(o))

describe('leaf shapes', () => {
  it('every species gives a closed outline from the petiole to the tip, with every vein ending inside the blade', () => {
    for (const name of Object.keys(FORMS)) for (const seed of [1, 7, 99]) {
      const f = leafForm(name, seeded(seed))
      const xs = f.outline.map((p) => p[0])
      expect(Math.max(...xs), name).toBeGreaterThan(0.95)
      expect(Math.max(...xs), name).toBeLessThan(1.1)
      expect(f.outline.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), name).toBe(true)
      for (const v of f.veins) expect(contains(f.outline, v.pts[v.pts.length - 1]!), `${name} vein end`).toBe(true)
    }
  })

  it('the trees differ in form the way field guides say: star-cut sweetgum, lobed maples, an entire birch and ginkgo', () => {
    const s = (n: string) => solidity(leafForm(n, seeded(3)).outline)
    expect(s('Sweetgum')).toBeLessThan(0.4)
    expect(s('Sugar maple')).toBeLessThan(0.6)
    expect(s('Sugar maple')).toBeLessThan(s('Red maple'))
    expect(s('Birch')).toBeGreaterThan(0.9)
    expect(s('Ginkgo')).toBeGreaterThan(0.85)
    // Birch is longer than wide; ginkgo is a wide fan.
    const wl = (n: string) => { const o = leafForm(n, seeded(3)).outline; const ys = o.map((p) => p[1]), xs = o.map((p) => p[0]); return (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs)) }
    expect(wl('Birch')).toBeLessThan(0.9)
    expect(wl('Ginkgo')).toBeGreaterThan(1.4)
  })

  it('no two leaves of a tree are the same', () => {
    const a = leafForm('Red maple', seeded(1)).outline, b = leafForm('Red maple', seeded(2)).outline
    const diff = a.reduce((m, p, i) => Math.max(m, Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1])), 0)
    expect(diff).toBeGreaterThan(0.01)
  })

  it('a vein ribbon tapers: its path is wider at the start than at the end', () => {
    const d = ribbon([[0, 0], [50, 0], [100, 0]], 8, 1)
    const nums = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number)
    const pts: Pt[] = []
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!])
    const near = (x: number) => pts.filter((p) => Math.abs(p[0] - x) < 2).map((p) => Math.abs(p[1]))
    expect(Math.max(...near(0))).toBeGreaterThan(Math.max(...near(100)) * 4)
  })
})

describe('the ginkgo fan', () => {
  it('runs out from its stalk in smooth concave curves, not straight wedge lines', () => {
    for (const seed of [1, 7, 99]) {
      const o = leafForm('Ginkgo', seeded(seed)).outline
      for (const sg of [-1, 1]) {
        // The fan's corner on this side: the far point turned most toward this side.
        const far = o.filter((p) => Math.hypot(p[0], p[1]) > 0.85 && Math.sign(p[1]) === sg)
        const corner = far.reduce((b, p) => (Math.abs(Math.atan2(p[1], p[0])) > Math.abs(Math.atan2(b[1], b[0])) ? p : b))
        const L = Math.hypot(corner[0], corner[1])
        // Points along the side, between the stalk and the corner.
        const sidePts = o.filter((p) => { const r = Math.hypot(p[0], p[1]); return r > 0.05 && r < 0.8 * L && Math.sign(p[1]) === sg })
        expect(sidePts.length).toBeGreaterThanOrEqual(5)
        // How far the side bows in from the straight line stalk-to-corner, toward the middle of the leaf.
        const depth = Math.max(...sidePts.map((p) => (sg * (corner[1] * p[0] - corner[0] * p[1])) / L))
        expect(depth).toBeGreaterThan(0.05)
      }
    }
  })
})

// Pebbles reach their shares: the ground keeps its share as the gaps, each stone stays inside its packing circle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Pebbles } from './pebbles'
import type { Paint, Stage } from './types'

/** Just enough of an SVG DOM for a pattern to build and move its elements in node. */
class El {
  attrs = new Map<string, string>()
  children: El[] = []
  style: Record<string, string> = {}
  parent: El | null = null
  innerHTML = ''
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  append(...c: El[]) { for (const x of c) { x.parent = this; this.children.push(x) } }
  replaceChildren(...c: El[]) { this.children = []; this.append(...c) }
  remove() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1) } }
  animate() { return { onfinish: null } }
}
const saved = (globalThis as { document?: unknown }).document
beforeAll(() => { (globalThis as { document?: unknown }).document = { createElementNS: () => new El() } })
afterAll(() => { (globalThis as { document?: unknown }).document = saved })

const paintOf = (shares: number[]): Paint => ({
  n: shares.length, colours: shares.map(() => ({ l: 0.5, c: 0, h: 0 })), shares, order: shares.map((_, i) => i), ground: 0,
  darkPaper: false, steps: false, version: 1, shown: shares.map(() => [0.5, 0, 0]), shownVersion: 1,
})
interface Inside { all: { x: number; y: number; r: number; s: number }[] }

function grow(shares: number[], preset: string, w = 900, h = 600) {
  const stage = { w, h, dpr: 1, svg: new El(), gl: null, paint: paintOf(shares), reduced: true } as unknown as Stage
  const p = new Pebbles(stage)
  p.setPreset(preset)
  p.resize()
  for (let i = 0; i < 4000 && !p.settled(); i++) p.tick(4)
  return { p, stage }
}

describe('Pebbles', () => {
  const shares = [0.35, 0.25, 0.2, 0.12, 0.08]
  for (const preset of ['mixed', 'even', 'big']) {
    it(`reach their shares and settle (${preset})`, () => {
      const { p } = grow(shares, preset)
      expect(p.settled()).toBe(true)
      const got = p.achieved()
      expect(Math.abs(got[0]! - shares[0]!)).toBeLessThan(0.03)
      for (let k = 1; k < shares.length; k++) expect(Math.abs(got[k]! - shares[k]!)).toBeLessThan(0.02)
    })
  }
  it('each stone stays inside its packing circle, and the circles do not overlap, so the cover counted is the cover seen', () => {
    const { p } = grow(shares, 'mixed')
    const all = (p as unknown as Inside).all
    expect(all.length).toBeGreaterThan(50)
    expect(Math.max(...all.map((a) => a.s))).toBeLessThanOrEqual(1)
    // Sweep along x: only circles closer in x than the two radii can meet.
    const byX = [...all].sort((a, b) => a.x - b.x), rMax = Math.max(...all.map((a) => a.r))
    let overlaps = 0
    for (let i = 0; i < byX.length; i++) {
      const a = byX[i]!
      for (let j = i + 1; j < byX.length && byX[j]!.x - a.x < a.r + rMax; j++) {
        const b = byX[j]!
        if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1e-6) overlaps++
      }
    }
    expect(overlaps).toBe(0)
  })
  it('stones are matte: a low dome of light with a darker rim, not a glossy bead', () => {
    const { stage } = grow([0.6, 0.2, 0.2], 'even')
    const defs = ((stage.svg as unknown as El).children[0] as El).children[0] as El
    const li = /<radialGradient id="[^"]+-li"[^>]*>(.*?)<\/radialGradient>/.exec(defs.innerHTML)?.[1] ?? ''
    const stops = [...li.matchAll(/offset="([\d.]+)" stop-color="(#fff|#000)" stop-opacity="([\d.]+)"/g)].map((m) => ({ at: Number(m[1]), white: m[2] === '#fff', a: Number(m[3]) }))
    const lit = stops.filter((q) => q.white), rim = stops.filter((q) => !q.white)
    const peak = Math.max(...lit.map((q) => q.a))
    expect(peak).toBeLessThanOrEqual(0.16)
    // A plateau: half the peak light still holds halfway out.
    const half = lit.filter((q) => q.at >= 0.5).map((q) => q.a)
    expect(Math.max(...half)).toBeGreaterThanOrEqual(peak / 2)
    expect(Math.max(...rim.map((q) => q.a))).toBeGreaterThan(peak)
  })
  it('when the ground’s share shrinks, more stones come in until it is reached again', () => {
    const { p, stage } = grow([0.5, 0.2, 0.15, 0.1, 0.05], 'mixed')
    expect(Math.abs(p.achieved()[0]! - 0.5)).toBeLessThan(0.03)
    stage.paint = paintOf(shares)
    p.recolour()
    expect(p.settled()).toBe(false)
    for (let i = 0; i < 4000 && !p.settled(); i++) p.tick(4)
    expect(Math.abs(p.achieved()[0]! - shares[0]!)).toBeLessThan(0.03)
  })
})

// Birds drawn as birds: far ones as rounded specks, near gulls as filled silhouettes, and everything drawn stays inside
// the box that the next frame clears (only that box is cleared, so anything outside it would smear across the sky).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AIR, dirOf, msSource, skyIrradiance, sunAtGround } from '../nature/sky-model'
import { Birds } from './sky-birds'

const W = 1200, H = 800, DPR = 2
type Call = { op: string; pts: [number, number][] }

/** A 2D context that records what is drawn, in device pixels. */
class Recorder {
  calls: Call[] = []
  private s = 1
  globalAlpha = 1
  fillStyle: unknown = ''
  strokeStyle: unknown = ''
  lineWidth = 1
  lineCap = ''
  lineJoin = ''
  private at(x: number, y: number): [number, number] { return [x * this.s, y * this.s] }
  private add(op: string, pts: [number, number][]) { this.calls.push({ op, pts }) }
  setTransform(a: number) { this.s = a }
  clearRect() { this.add('clear', []) }
  fillRect(x: number, y: number, w: number, h: number) { this.add('fillRect', [this.at(x, y), this.at(x + w, y + h)]) }
  drawImage(_: unknown, x: number, y: number, w: number, h: number) { this.add('drawImage', [this.at(x, y), this.at(x + w, y + h)]) }
  beginPath() { /* recorded per point */ }
  closePath() { /* no new points */ }
  moveTo(x: number, y: number) { this.add('path', [this.at(x, y)]) }
  lineTo(x: number, y: number) { this.add('path', [this.at(x, y)]) }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.add('curve', [this.at(cx, cy), this.at(x, y)]) }
  ellipse(x: number, y: number, rx: number, ry: number) { const r = Math.max(rx, ry); this.add('path', [this.at(x - r, y - r), this.at(x + r, y + r)]) }
  fill() { this.add('fill', []) }
  stroke() { this.add('stroke', []) }
  createRadialGradient() { return { addColorStop() { /* colours are not checked here */ } } }
}
class FakeCanvas { width = 0; height = 0; className = ''; ctx = new Recorder(); setAttribute() { /* aria */ } getContext() { return this.ctx } remove() { /* gone */ } }

const g = globalThis as unknown as Record<string, unknown>
const saved = { document: g.document, innerWidth: g.innerWidth, innerHeight: g.innerHeight, devicePixelRatio: g.devicePixelRatio }
beforeAll(() => {
  g.document = { createElement: () => new FakeCanvas() }
  g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = DPR
})
afterAll(() => { Object.assign(g, saved) })

/** Fly a flock under a sun this high for a while; every frame's drawing, with the box that frame left to clear. */
function fly(sunEl: number, frames: number) {
  let canvas: FakeCanvas | null = null
  const birds = new Birds({ append: (c: FakeCanvas) => { canvas = c } } as unknown as HTMLElement, () => [0, 0, 1])
  const s = dirOf(4, sunEl), skyE = skyIrradiance(s)
  birds.setLight({ sun: s, air: AIR, sunG: sunAtGround(s).spectrum, skyE, ms: msSource(skyE), exposure: 1, sunAz: 4, sunEl }, `el${sunEl}`)
  const ctx = (canvas as unknown as FakeCanvas).ctx
  const out: { calls: Call[]; box: [number, number, number, number] | null }[] = []
  for (let k = 1; k <= frames; k++) {
    ctx.calls = []
    birds.frame(k * 40, false)
    out.push({ calls: ctx.calls, box: (birds as unknown as { box: [number, number, number, number] | null }).box })
  }
  return out
}

function outside(run: ReturnType<typeof fly>): number {
  let bad = 0
  for (const f of run) {
    const pts = f.calls.filter((c) => c.op !== 'clear').flatMap((c) => c.pts)
    if (!pts.length) continue
    const b = f.box
    if (!b) { bad += pts.length; continue }
    for (const [x, y] of pts) if ((x < b[0] || x > b[2] || y < b[1] || y > b[3]) && x > 0 && y > 0 && x < W * DPR && y < H * DPR) bad++
  }
  return bad
}

describe('sky birds', () => {
  it('near gulls are filled silhouettes, kept inside the box cleared next frame', () => {
    const run = fly(18, 1500)
    const drawn = run.filter((f) => f.calls.some((c) => c.op === 'curve'))
    expect(drawn.length).toBeGreaterThan(50)
    for (const f of drawn) expect(f.calls.some((c) => c.op === 'fill')).toBe(true)
    expect(outside(run)).toBe(0)
  })
  it('far starlings are rounded specks, wider than tall (no square grains), kept inside the box cleared next frame', () => {
    const run = fly(3, 60)
    const rects = run.flatMap((f) => f.calls.filter((c) => c.op === 'fillRect').map((c) => c.pts))
    expect(rects.length).toBeGreaterThan(2000)
    // Two crossed bars per speck, on one centre: the first wider than tall, the second taller than wide, and the
    // speck as a whole wider than tall.
    expect(rects.length % 2).toBe(0)
    let bad = 0
    for (let k = 0; k < rects.length; k += 2) {
      const [a0, a1] = rects[k]!, [b0, b1] = rects[k + 1]!
      const aw = a1[0] - a0[0], ah = a1[1] - a0[1], bw = b1[0] - b0[0], bh = b1[1] - b0[1]
      const same = Math.abs((a0[0] + a1[0]) - (b0[0] + b1[0])) < 1e-6 && Math.abs((a0[1] + a1[1]) - (b0[1] + b1[1])) < 1e-6
      if (!same || !(aw > ah) || !(bh > bw) || !(aw > bh)) bad++
    }
    expect(bad).toBe(0)
    expect(outside(run)).toBe(0)
  })
})

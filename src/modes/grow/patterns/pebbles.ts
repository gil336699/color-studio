// Pebbles: circles drop into free spots and grow until they touch (a growing circle packing). Each circle holds a
// stone: a slightly oval, irregular outline that fits inside it, lit from the top left with a soft contact shadow,
// like a pebble mosaic set in mortar. Area picture: the ground colour keeps its share as the gaps (packing stops when
// the stones cover the rest), and each new pebble takes the colour furthest below its share of the stone area, so
// the real shares match the share bar.
import { mulberry32 } from '../../../engine'
import { discCoverage, discRoom, discsToLift } from './fill'
import { figureShares, pickBehind, shareOut } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
/** A pebble: its circle (x, y, r) for packing, the stone shape drawn at s × r and its drawn area as a share of the
 * circle's (k), and its elements (the stone with its light, and its shadow). */
interface Pebble { x: number; y: number; r: number; max: number; grow: boolean; colour: number; shape: number; s: number; k: number; el: SVGGElement; body: SVGUseElement; sh: SVGUseElement }
interface PebbleSet { min: number; max: number; skew: number; gap: number }
const SETS: Record<string, PebbleSet> = {
  mixed: { min: 3, max: 90, skew: 2.6, gap: 1.8 },
  even: { min: 9, max: 16, skew: 1, gap: 2 },
  big: { min: 2.5, max: 170, skew: 4, gap: 1.6 },
}
const CELL = 24
const SHAPES = 40
/** How far a stone may grow past its circle (toward the circle's area): where two meet, one rests over the other. */
const SPILL = 1.07
let instances = 0

/**
 * Stone outlines that fit inside the unit circle: an oval (aspect 0.8 to 0.97) with three gentle bulges, turned at
 * random (the turn is built in, so the light stays at the top left), scaled so the farthest point touches the circle.
 * Returns the paths and each one's area as a share of the circle's.
 */
export function stoneShapes(count: number, rand: () => number): { d: string; k: number }[] {
  const out: { d: string; k: number }[] = []
  const M = 48
  for (let s = 0; s < count; s++) {
    const q = 0.8 + 0.17 * rand(), turn = rand() * Math.PI
    const a3 = 0.035 * rand(), a4 = 0.022 * rand(), a5 = 0.014 * rand()
    const p3 = rand() * 6.283, p4 = rand() * 6.283, p5 = rand() * 6.283
    const pts: [number, number][] = []
    let far = 0
    for (let i = 0; i < M; i++) {
      const th = (i / M) * Math.PI * 2
      const e = q / Math.sqrt((q * Math.cos(th)) ** 2 + Math.sin(th) ** 2)
      const r = e * (1 + a3 * Math.cos(3 * th + p3) + a4 * Math.cos(4 * th + p4) + a5 * Math.cos(5 * th + p5))
      const x = r * Math.cos(th + turn), y = r * Math.sin(th + turn)
      pts.push([x, y])
      far = Math.max(far, Math.hypot(x, y))
    }
    for (const p of pts) { p[0] /= far; p[1] /= far }
    let area = 0
    for (let i = 0, j = M - 1; i < M; j = i++) area += ((pts[j] as [number, number])[0] + (pts[i] as [number, number])[0]) * ((pts[j] as [number, number])[1] - (pts[i] as [number, number])[1])
    const f = (v: number) => v.toFixed(4)
    const mid = (i: number): [number, number] => { const a = pts[i % M] as [number, number], b = pts[(i + 1) % M] as [number, number]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
    let d = `M${f(mid(0)[0])} ${f(mid(0)[1])}`
    for (let i = 1; i <= M; i++) { const c = pts[i % M] as [number, number], m = mid(i); d += `Q${f(c[0])} ${f(c[1])} ${f(m[0])} ${f(m[1])}` }
    out.push({ d: d + 'Z', k: Math.abs(area / 2) / Math.PI })
  }
  return out
}

export class Pebbles implements Pattern {
  readonly id = 'pebbles'
  readonly label = 'Pebbles'
  readonly caption = 'Pebbles grow until they touch. The ground keeps its share as the gaps and every pebble colour gets its share of the area; squint, and pebbles with the ground\u2019s value sink into it.'
  readonly hint = 'Tap or drag to clear a patch'
  readonly kind = 'svg' as const
  readonly picture = 'area' as const
  readonly presets: readonly Preset[] = [{ id: 'mixed', label: 'Mixed sizes' }, { id: 'even', label: 'Even' }, { id: 'big', label: 'Big and small' }]
  preset = 'mixed'
  steps = 0
  private root: SVGGElement
  private bg: SVGRectElement
  private g: SVGGElement
  private shadows: SVGGElement
  private stones: { d: string; k: number }[]
  private ids: string
  private all: Pebble[] = []
  private grid: Pebble[][] = []
  private cols = 0
  private rows = 0
  private rand = mulberry32(9)
  private fails = 0
  private have: number[] = []

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.g = document.createElementNS(NS, 'g')
    this.shadows = document.createElementNS(NS, 'g')
    this.ids = `peb${++instances}`
    this.stones = stoneShapes(SHAPES, mulberry32(41))
    // Shared shapes and lights: every stone is a <use> of one of the shapes; the light and the shadow are gradients
    // over each stone's own box, so they never turn with it.
    const defs = document.createElementNS(NS, 'defs')
    defs.innerHTML = this.stones.map((st, i) => `<path id="${this.ids}-s${i}" d="${st.d}" style="fill:inherit;stroke:none"/>`).join('') +
      `<radialGradient id="${this.ids}-li" cx=".4" cy=".34" r=".72" fx=".33" fy=".26"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".34" stop-color="#fff" stop-opacity=".1"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset=".64" stop-color="#000" stop-opacity="0"/><stop offset=".9" stop-color="#000" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".27"/></radialGradient>` +
      `<radialGradient id="${this.ids}-sh" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#000" stop-opacity=".42"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    this.root.append(defs, this.bg, this.shadows, this.g)
    this.root.style.display = 'none'
    s.svg.append(this.root)
  }

  /** Place a pebble's stone and shadow at its circle. */
  private place(p: Pebble) {
    const t = `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${(p.r * p.s).toFixed(2)})`
    p.el.setAttribute('transform', t)
    p.sh.setAttribute('transform', `translate(${(p.x + p.r * 0.07).toFixed(1)} ${(p.y + p.r * 0.11).toFixed(1)}) scale(${(p.r * p.s * 1.06).toFixed(2)})`)
  }

  private get set(): PebbleSet { return SETS[this.preset] ?? (SETS.mixed as PebbleSet) }
  show(on: boolean) { this.root.style.display = on ? '' : 'none' }

  resize() {
    this.bg.setAttribute('width', String(this.s.w))
    this.bg.setAttribute('height', String(this.s.h))
    this.restart()
  }

  private restart() {
    this.g.replaceChildren()
    this.shadows.replaceChildren()
    this.all = []
    this.cols = Math.ceil(this.s.w / CELL) + 1
    this.rows = Math.ceil(this.s.h / CELL) + 1
    this.grid = Array.from({ length: this.cols * this.rows }, () => [])
    this.fails = 0
    this.have = new Array<number>(this.s.paint.n).fill(0)
  }

  private cellOf(x: number, y: number) {
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / CELL))), cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / CELL)))
    return cy * this.cols + cx
  }

  /** Pebbles whose centres are within `r` of (x, y)'s cell neighbourhood. */
  private around(x: number, y: number, r: number, f: (p: Pebble) => boolean): boolean {
    const reach = Math.ceil(r / CELL)
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL)
    for (let j = Math.max(0, cy - reach); j <= Math.min(this.rows - 1, cy + reach); j++) {
      for (let i = Math.max(0, cx - reach); i <= Math.min(this.cols - 1, cx + reach); i++) {
        for (const p of this.grid[j * this.cols + i] as Pebble[]) if (f(p)) return true
      }
    }
    return false
  }

  private wanted(): number { const paint = this.s.paint; return 1 - (paint.shares[paint.ground] ?? 0) }

  tick(boost: number) {
    const set = this.set
    const limit = this.wanted()
    const until = performance.now() + 4 * boost
    // Grow the growing ones.
    const speed = 1.6 * boost
    let growing = 0
    for (const p of this.all) {
      if (!p.grow) continue
      let r = Math.min(p.max, p.r + speed)
      r = Math.min(r, p.x, p.y, this.s.w - p.x, this.s.h - p.y)
      this.around(p.x, p.y, r + set.max + set.gap, (q) => {
        if (q === p) return false
        const d = Math.hypot(q.x - p.x, q.y - p.y) - q.r - set.gap
        if (d < r) r = Math.max(p.r, d)
        return false
      })
      if (r <= p.r + 0.01 || r >= p.max) p.grow = false
      p.r = r
      this.place(p)
      if (p.grow) growing++
    }
    this.steps++
    // Drop new ones while the ground still has more than its share (counting what growing pebbles will likely add);
    // at the share, everything stops growing.
    const room = discRoom(this.all.map((p) => ({ r: Pebbles.eq(p), max: p.max * Math.sqrt(p.k), grow: p.grow })), this.s.w * this.s.h, limit)
    if (room === 'full') { for (const p of this.all) p.grow = false; return }
    if (room === 'wait') return
    let made = 0
    while (made < 14 * boost && growing < 260 && performance.now() < until) {
      const x = set.min + this.rand() * (this.s.w - 2 * set.min), y = set.min + this.rand() * (this.s.h - 2 * set.min)
      const hit = this.around(x, y, set.max + set.min + set.gap, (q) => Math.hypot(q.x - x, q.y - y) < q.r + set.min + set.gap)
      if (hit) { if (++this.fails > 4000) break; continue }
      this.fails = Math.max(0, this.fails - 20)
      const max = set.min + (set.max - set.min) * Math.pow(this.rand(), set.skew)
      const shape = Math.floor(this.rand() * SHAPES)
      const k0 = (this.stones[shape] as { k: number }).k
      const sc = Math.min(SPILL, 1 / Math.sqrt(k0))
      const k = k0 * sc * sc
      const colour = pickBehind(figureShares(this.s.paint), this.have, Math.PI * max * max * 0.7 * k)
      const p = this.stone(x, y, max, shape, sc, k, colour)
      this.all.push(p)
      ;(this.grid[this.cellOf(x, y)] as Pebble[]).push(p)
      this.have[colour] = (this.have[colour] ?? 0) + Math.PI * max * max * 0.7 * k
      made++
      growing++
    }
    this.rebalance()
  }

  /** A new stone: the body (its colour) with the light over it, and its shadow underneath all stones. */
  private stone(x: number, y: number, max: number, shape: number, s: number, k: number, colour: number): Pebble {
    const el = document.createElementNS(NS, 'g')
    const body = document.createElementNS(NS, 'use')
    body.setAttribute('href', `#${this.ids}-s${shape}`)
    body.setAttribute('class', `f${colour}`)
    const light = document.createElementNS(NS, 'use')
    light.setAttribute('href', `#${this.ids}-s${shape}`)
    light.setAttribute('fill', `url(#${this.ids}-li)`)
    el.append(body, light)
    const sh = document.createElementNS(NS, 'use')
    sh.setAttribute('href', `#${this.ids}-s${shape}`)
    sh.setAttribute('fill', `url(#${this.ids}-sh)`)
    this.g.append(el)
    this.shadows.append(sh)
    const p: Pebble = { x, y, r: 1, max, grow: true, colour, shape, s, k, el, body, sh }
    this.place(p)
    return p
  }

  /** The circle of a stone with the same area, for the area maths. */
  private static eq(p: Pebble): number { return p.r * Math.sqrt(p.k) }

  /** Book the real areas, so the next picks follow what pebbles really became. */
  private rebalance() {
    const have = new Array<number>(this.s.paint.n).fill(0)
    for (const p of this.all) have[p.colour] = (have[p.colour] ?? 0) + Math.PI * p.k * (p.grow ? Math.max(p.r, p.max * 0.7) : p.r) ** 2
    this.have = have
  }

  draw() { this.bg.setAttribute('class', `f${this.s.paint.ground}`) }

  private pop(x: number, y: number, r: number) {
    const gone = new Set<Pebble>()
    this.around(x, y, r + this.set.max, (p) => { if (Math.hypot(p.x - x, p.y - y) < r + p.r * 0.5) gone.add(p); return false })
    if (!gone.size) return
    for (const p of gone) {
      const cell = this.grid[this.cellOf(p.x, p.y)] as Pebble[]
      cell.splice(cell.indexOf(p), 1)
      if (this.s.reduced) { p.el.remove(); p.sh.remove() }
      else for (const e of [p.el, p.sh]) { const a = e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }); a.onfinish = () => e.remove() }
    }
    this.all = this.all.filter((p) => !gone.has(p))
    this.fails = 0
    this.rebalance()
  }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) { if (kind !== 'up') this.pop(x, y, 46) }
  seed() { this.pop(this.s.w * (0.15 + 0.7 * this.rand()), this.s.h * (0.15 + 0.7 * this.rand()), 110) }
  clear() { this.restart() }
  setPreset(id: string) { if (SETS[id]) { this.preset = id; this.restart() } }

  recolour() {
    const paint = this.s.paint
    // Too much ground cover for the new share? Lift the smallest pebbles until it fits; too little, and growth resumes.
    const lift = discsToLift(this.all.map(Pebbles.eq), this.s.w * this.s.h, this.wanted())
    if (lift.length) {
      const gone = new Set(lift.map((i) => this.all[i]))
      for (const p of gone) {
        if (!p) continue
        const cell = this.grid[this.cellOf(p.x, p.y)] as Pebble[]
        cell.splice(cell.indexOf(p), 1)
        p.el.remove()
        p.sh.remove()
      }
      this.all = this.all.filter((p) => !gone.has(p))
    }
    this.fails = 0
    const { colour, have } = shareOut(this.all.map((p) => Math.PI * p.k * p.r * p.r), figureShares(paint), paint.n)
    this.all.forEach((p, i) => { p.colour = colour[i] ?? 0; p.body.setAttribute('class', `f${p.colour}`) })
    this.have = have
  }

  achieved(): number[] {
    const paint = this.s.paint
    return discCoverage(this.all.map((p) => ({ r: Pebbles.eq(p), colour: p.colour })), this.s.w * this.s.h, paint.n, paint.ground)
  }

  dispose() { this.root.remove(); this.all = []; this.grid = [] }
}
